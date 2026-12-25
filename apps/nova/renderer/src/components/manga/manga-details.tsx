import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Sparkles,
  Undo2,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";

import { MoreMenu } from "@/components/ui/more-menu";
import { bridge } from "@/lib/bridge";
import { chapterSequence } from "@/lib/manga-reader";
import { useSettings } from "@/lib/queries";
import type { ReaderImages } from "@/lib/reader-images";
import type { MangaBook, MangaChapter } from "../../../../shared/manga";
import { mediaBannerPresentation } from "../../../../shared/media-appearance";
import { OFFLINE_MANGA_SOURCE } from "../../../../shared/offline-downloads";
import { AniListListControl } from "../media/anilist-list-control";
import { CineHero, CineTitle } from "../media/cine-hero";
import { MangaUnreadBadge } from "../media/completion-badges";
import { PluginToolDialog } from "../plugins/PluginToolDialog";
import { useMangaImage } from "./manga-feature";
import "../media/anime-workspace.css";
import "./manga.css";

const PAGE = 60;
const statuses: Record<string, string> = {
  RELEASING: "Ongoing",
  FINISHED: "Completed",
  NOT_YET_RELEASED: "Not released yet",
  CANCELLED: "Cancelled",
  HIATUS: "On hiatus",
};
const origins: Record<string, string> = {
  JP: "Manga",
  KR: "Manhwa",
  CN: "Manhua",
};

/** Sources often repeat the number in the title: "Chapter 12: Arrival". */
function chapterText({ chapter, title, index }: MangaChapter) {
  if (!/^\d/.test(chapter))
    return { heading: title || chapter || `Chapter ${index + 1}`, name: "" };
  const number = chapter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const name = title
    .replace(
      new RegExp(
        `^(?:ch(?:apter)?\\.?\\s*)?${number}(?![\\d.])\\s*[:\\-–—]?\\s*`,
        "i",
      ),
      "",
    )
    .trim();
  return { heading: `Chapter ${chapter}`, name };
}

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
  /** The page Back returns to. */
  backLabel?: string;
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
  const [limit, setLimit] = useState(PAGE);
  const data = info.data;
  const mangaId = catalogueId ?? data?.id;
  const toolsMenu = useRef<HTMLSpanElement>(null);
  const chapterList = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState(false);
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
  const banner = settings
    ? mediaBannerPresentation(settings.appearance, !!data?.banner)
    : null;
  const coverArt = useMangaImage(props.images, backgroundHandle);
  const bannerArt = useMangaImage(
    props.images,
    banner && !banner.hidden ? data?.banner : undefined,
  );
  const ordered = chapterSequence(chapters.data ?? [], "", "");
  const filtered = ordered.filter((chapter) =>
    `${chapter.title} ${chapter.chapter}`
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  const displayChapters = newest ? [...filtered].reverse() : filtered;
  const current = ordered.find(
    (chapter) => chapter.id === progress.data?.chapterId,
  );
  const score =
    data?.score != null && !settings?.privacy.hideAudienceScores
      ? `${(data.score / 10).toFixed(1)} / 10`
      : null;
  const type = data && (origins[data.origin ?? ""] ?? "Manga");
  const status = data?.status
    ? (statuses[data.status] ?? data.status.replaceAll("_", " ").toLowerCase())
    : null;
  const otherTitles = (data?.titles ?? [])
    .filter((name) => name && name !== title)
    .slice(0, 4);
  const about = [
    ["Type", type],
    ["Status", status],
    ["First published", data?.year],
    ["Chapters", data?.chapters],
    ["Volumes", data?.volumes],
    ["Genres", data?.genres.join(", ")],
    ["Also known as", otherTitles.join(", ")],
  ].filter((row): row is [string, string | number] => !!row[1]);
  const showAll = (value: string) => {
    setFilter(value);
    setLimit(PAGE);
  };
  const finding = props.resolving || (!!book && chapters.isPending);
  return (
    <article className="cine-page manga-info" data-manga-details>
      <CineHero
        label={title}
        backdrop={bannerArt.data}
        poster={
          // The cover is only a stand-in once the wide artwork is ruled out.
          banner?.hidden || info.isLoading || (data?.banner && !bannerArt.error)
            ? null
            : coverArt.data
        }
        cover={
          <div className="manga-info__art">
            <InformationCover
              key={backgroundHandle || "empty"}
              handle={backgroundHandle}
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
        }
        blurred={banner?.blurred}
        opacity={
          settings &&
          settings.appearance.bannerOpacity * (banner?.dimmed ? 0.05 : 1)
        }
        position={settings?.appearance.bannerPosition}
        size={banner?.size}
      >
        <button type="button" className="cine-back" onClick={props.onBack}>
          <ArrowLeft size={17} aria-hidden="true" />
          {props.backLabel ?? "Manga"}
        </button>
        <CineTitle>{title}</CineTitle>
        {data && (
          <p className="manga-facts">
            {[
              type,
              data.year,
              status,
              score,
              data.genres.slice(0, 3).join(", "),
            ]
              .filter(Boolean)
              .map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            {book && (
              <MangaUnreadBadge provider={props.provider} bookId={book.id} />
            )}
          </p>
        )}
        {info.isLoading && (
          <div
            className="cine-hero-loading manga-info__loading"
            role="status"
            aria-label="Loading information"
          >
            <span />
          </div>
        )}
        {info.error && (
          <p role="alert" className="cine-hero-error">
            Catalogue information could not load.{" "}
            <button
              type="button"
              className="cine-more-text"
              onClick={() => void info.refetch()}
            >
              Retry information
            </button>
          </p>
        )}
        {data?.description && (
          <>
            <p className={`cine-lead ${expanded ? "" : "cine-clamp"}`}>
              {data.description}
            </p>
            {data.description.length > 210 && (
              <button
                type="button"
                className="cine-more-text"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? "Show less" : "Read more"}
              </button>
            )}
          </>
        )}
        <div className="cine-actions">
          {props.sourceChoices ? (
            <button
              type="button"
              className="cine-pill manga-pill"
              onClick={() =>
                chapterList.current?.scrollIntoView({ block: "start" })
              }
            >
              Choose a source
            </button>
          ) : !props.provider ? (
            <Link className="cine-pill" to="/extensions">
              <Plus size={20} aria-hidden="true" />
              Add a manga source
            </Link>
          ) : (
            <button
              type="button"
              className="cine-pill"
              disabled={
                !book ||
                chapters.isPending ||
                !ordered.length ||
                !!progress.error ||
                progress.isPending
              }
              onClick={() => props.onRead()}
            >
              <BookOpen size={20} aria-hidden="true" />
              {finding
                ? "Finding chapters…"
                : !ordered.length
                  ? "No chapters to read"
                  : !progress.data
                    ? "Start reading"
                    : current && /^\d/.test(current.chapter)
                      ? `Continue chapter ${current.chapter}`
                      : "Continue reading"}
            </button>
          )}
          <button
            type="button"
            className="cine-round"
            aria-label={
              props.saved ? `Remove bookmark for ${title}` : `Bookmark ${title}`
            }
            title={props.saved ? "Remove bookmark" : "Bookmark"}
            aria-pressed={props.saved}
            disabled={props.saving || (!book && !data)}
            onClick={props.onBookmark}
          >
            <Bookmark
              size={20}
              fill={props.saved ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>
          {mangaId && mangaTools.length > 0 && (
            <span ref={toolsMenu} className="contents">
              <MoreMenu
                label="Manga tools"
                icon={<Sparkles size={20} aria-hidden="true" />}
              >
                {mangaTools.map(({ plugin, panel }) => (
                  <button
                    key={`${plugin}:${panel.id}`}
                    type="button"
                    data-close
                    onClick={() =>
                      setSelectedTool({
                        id: plugin,
                        panelId: panel.id,
                        label: panel.title,
                        mangaId,
                      })
                    }
                  >
                    {panel.title}
                  </button>
                ))}
              </MoreMenu>
            </span>
          )}
          <MoreMenu label="More options">
            {settings?.privacy.mangaUnreadCount && book && (
              <>
                <button
                  type="button"
                  data-close
                  disabled={mark.isPending || !chapters.data}
                  onClick={() => mark.mutate(true)}
                >
                  <Check size={16} aria-hidden="true" />
                  Mark all chapters read
                </button>
                <button
                  type="button"
                  data-close
                  disabled={mark.isPending || !chapters.data}
                  onClick={() => mark.mutate(false)}
                >
                  <Undo2 size={16} aria-hidden="true" />
                  Mark all chapters unread
                </button>
              </>
            )}
            {mangaId || book ? (
              <div className="px-3">
                <AniListListControl
                  type="MANGA"
                  source={mangaId ? "anilist" : props.provider}
                  id={String(mangaId || book!.id)}
                  title={title}
                />
              </div>
            ) : null}
            <Link to="/extensions" data-close>
              <ExternalLink size={16} aria-hidden="true" />
              Manage extensions
            </Link>
          </MoreMenu>
        </div>
        {mark.error && (
          <p role="alert" className="cine-hero-error">
            {mark.error.message}
          </p>
        )}
      </CineHero>

      <div className="cine-sections">
        <section
          ref={chapterList}
          className="cine-section manga-chapters"
          aria-label="Manga chapters"
          aria-busy={finding}
        >
          <div className="cine-section-head">
            <h2>Chapters</h2>
            {book && chapters.data && (
              <p className="cine-quiet">{ordered.length} available</p>
            )}
            <div className="cine-section-tools">
              {props.provider && (
                <p className="cine-source">
                  Reading from{" "}
                  <strong className="manga-info__provider">
                    {props.sourceName}
                  </strong>
                </p>
              )}
              {props.onChooseSource && !props.sourceChoices && (
                <button
                  type="button"
                  className="anime-subtle-button"
                  aria-label="Choose reading source"
                  onClick={props.onChooseSource}
                >
                  Change source
                </button>
              )}
              {ordered.length > 0 && !props.sourceChoices && (
                <>
                  <input
                    type="search"
                    aria-label="Find a chapter"
                    placeholder="Find a chapter"
                    value={filter}
                    onChange={(event) => showAll(event.target.value)}
                  />
                  <select
                    aria-label="Chapter order"
                    value={newest ? "newest" : "oldest"}
                    onChange={(event) => {
                      setNewest(event.target.value === "newest");
                      setLimit(PAGE);
                    }}
                  >
                    <option value="oldest">Oldest first</option>
                    <option value="newest">Newest first</option>
                  </select>
                </>
              )}
            </div>
          </div>
          {download.isSuccess && (
            <p role="status" className="cine-notice">
              Chapter saved.
              <Link className="cine-link" to="/downloads">
                Open Downloads
              </Link>
            </p>
          )}
          {download.isError && download.variables && (
            <p role="alert" className="cine-notice">
              {download.error.message.replace(
                /^Error invoking remote method '[^']+': Error: /,
                "",
              )}
              <button
                type="button"
                className="cine-link"
                onClick={() => download.mutate(download.variables!)}
              >
                Retry download
              </button>
            </p>
          )}
          {progress.error && book && (
            <p role="alert" className="cine-notice">
              Saved reading progress could not load.
              <button
                type="button"
                className="cine-link"
                onClick={() => void progress.refetch()}
              >
                Retry progress
              </button>
            </p>
          )}
          {finding ? (
            <div role="status" className="manga-chapter-grid">
              <span className="sr-only">
                {props.resolving
                  ? `Finding this manga in ${props.sourceName}…`
                  : "Loading chapters…"}
              </span>
              {Array.from({ length: 12 }, (_, index) => (
                <div key={index} className="manga-chapter-skeleton" />
              ))}
            </div>
          ) : props.resolutionError ? (
            <>
              <Message title="Manga could not be matched" alert>
                <p>{props.resolutionError}</p>
                <button type="button" onClick={props.onRetryResolution}>
                  <RefreshCw size={16} aria-hidden="true" />
                  Retry matching
                </button>
              </Message>
              {props.sourceChoices}
            </>
          ) : props.sourceChoices ? (
            <>
              {!book && props.provider && (
                <h3>No matching manga in {props.sourceName}</h3>
              )}
              {props.sourceChoices}
              <button
                type="button"
                className="anime-subtle-button"
                onClick={() => props.onSearch(title)}
              >
                Search all sources
              </button>
            </>
          ) : !props.provider ? (
            <Message title="Add a source to see chapters">
              <p>Vestra reads chapters from the manga sources you install.</p>
              <Link to="/extensions">Manage extensions</Link>
            </Message>
          ) : !book ? (
            <Message title={`No matching manga in ${props.sourceName}`}>
              <p>No unique title match was found in the selected source.</p>
              <button type="button" onClick={props.onRetryResolution}>
                Retry matching
              </button>
              <button type="button" onClick={() => props.onSearch(title)}>
                Search all sources
              </button>
            </Message>
          ) : chapters.error ? (
            <Message title="Chapters could not load" alert>
              <p>The selected source could not return its chapter list.</p>
              <button type="button" onClick={() => void chapters.refetch()}>
                Retry chapters
              </button>
            </Message>
          ) : !ordered.length ? (
            <Message title="No chapters available">
              <p>This source has no chapters for this title yet.</p>
              <button type="button" onClick={() => void chapters.refetch()}>
                Refresh chapters
              </button>
            </Message>
          ) : !filtered.length ? (
            <Message title="No chapters match your search">
              <button type="button" onClick={() => showAll("")}>
                Clear chapter search
              </button>
            </Message>
          ) : (
            <>
              <ul className="manga-chapter-grid">
                {displayChapters.slice(0, limit).map((chapter) => {
                  const { heading, name } = chapterText(chapter);
                  const label = chapter.title || `Chapter ${chapter.chapter}`;
                  const here = chapter === current;
                  const detail = [name, chapter.language, chapter.scanlator]
                    .filter(Boolean)
                    .join(", ");
                  const saving =
                    download.isPending &&
                    download.variables?.chapter === chapter.id;
                  return (
                    <li
                      key={chapter.id}
                      className="manga-chapter"
                      data-current={here || undefined}
                    >
                      <button
                        type="button"
                        className="manga-info__chapter"
                        aria-label={`Open ${label}`}
                        title={name || undefined}
                        onClick={() => props.onRead(chapter.id)}
                      >
                        <strong>{heading}</strong>
                        {(here || detail) && (
                          <span>
                            {here &&
                              `Continue on page ${progress.data!.page + 1}${detail ? ", " : ""}`}
                            {detail}
                          </span>
                        )}
                      </button>
                      {props.provider !== OFFLINE_MANGA_SOURCE && (
                        <button
                          type="button"
                          className="cine-tool"
                          title="Download for offline reading"
                          aria-label={`Download ${label}`}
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
                          {saving ? (
                            <span
                              role="status"
                              className="loading loading-spinner loading-xs"
                              aria-label="Downloading chapter"
                            />
                          ) : (
                            <Download size={17} aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {filtered.length > limit && (
                <button
                  type="button"
                  className="anime-subtle-button"
                  onClick={() => setLimit((old) => old + PAGE)}
                >
                  Show more chapters
                </button>
              )}
            </>
          )}
        </section>
        {data && (
          <section className="cine-section" aria-labelledby="manga-about">
            <h2 id="manga-about">About</h2>
            <dl className="cine-about">
              {about.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="cine-quiet manga-credit">
              Publication information from AniList
            </p>
          </section>
        )}
      </div>
      {selectedTool && selectedTool.mangaId === mangaId && (
        <PluginToolDialog
          {...selectedTool}
          onClose={() => {
            setSelectedTool(null);
            toolsMenu.current?.querySelector("button")?.focus();
          }}
        />
      )}
    </article>
  );
}

function Message({
  title,
  alert,
  children,
}: {
  title: string;
  alert?: boolean;
  children: ReactNode;
}) {
  return (
    <div role={alert ? "alert" : undefined} className="anime-hub-empty">
      <h3>{title}</h3>
      {children}
    </div>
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
      className="manga-blank"
      aria-label={
        cover.error || failed ? "Cover could not load" : "Cover artwork"
      }
    >
      <BookOpen size={28} aria-hidden="true" />
      <small>
        {cover.isFetching || retrying ? "Loading cover…" : "Cover unavailable"}
      </small>
      {(cover.error || failed) && (
        <button
          type="button"
          className="cine-more-text"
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
