import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mediaKey, type MediaItem, type WatchlistStatus } from "@vestra/types";
import { ListPlus, Play, Trash2 } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { MangaCover, StatusField } from "@/components/home/home-shelves";
import type { ContinueEntry } from "@/components/home/use-continue-entries";
import { useMyMedia } from "@/components/home/use-my-media";
import { DiscoveryCover } from "@/components/manga/manga-discovery";
import {
  AnimePoster,
  animeDetailLink,
  chooseSourceLink,
} from "@/components/media/anime-hub-cards";
import {
  useAnimeHub,
  useAnimeHubActions,
} from "@/components/media/anime-hub-context";
import { screenDetailsHref } from "@/components/media/anime-command";
import { AnimeUnwatchedBadge } from "@/components/media/completion-badges";
import { useScreenReturn } from "@/components/media/use-screen-return";
import { MoreMenu } from "@/components/ui/more-menu";
import { bridge, type LibraryEntry } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import { keys, useLibraryEntries, useSettings } from "@/lib/queries";
import { ContinueShelfNotice } from "@/lib/use-continue-shelf";
import type { MangaBookmark } from "../../../shared/manga";
import "@/styles/cinema.css";
import "./library.css";

const LISTS = [
  { id: "progress", label: "In progress" },
  { id: "planned", label: "Planned" },
  { id: "completed", label: "Finished" },
  { id: "paused", label: "On hold" },
  { id: "dropped", label: "Dropped" },
  { id: "device", label: "On this device" },
  { id: "history", label: "History" },
] as const;
type ListId = (typeof LISTS)[number]["id"];

const KINDS = {
  all: "All media",
  anime: "Anime",
  manga: "Manga",
  movie: "Films",
  tv: "TV shows",
} as const;
type KindFilter = keyof typeof KINDS;

const ORDERS = {
  recent: "Newest first",
  alphabetical: "A to Z",
  release: "Release year",
} as const;
type Order = keyof typeof ORDERS;

/** One poster, whatever it stands for. */
interface Row {
  key: string;
  kind: string;
  title: string;
  /** When it was last opened, saved or watched. */
  at: number;
  year?: number | null;
  item?: MediaItem;
  art?: ReactNode;
  detail: string;
  href?: string;
  /** Kept on Back so the page returns to this poster. */
  returnKey: string;
  percent?: number | null;
  action?: { label: string; name: string; busy?: boolean; run: () => void };
  /** Shown in place of the action when no source can play it. */
  choose?: string;
  error?: string;
  /** Set for titles in the user's lists. */
  status?: WatchlistStatus;
  entry?: ContinueEntry;
  bookmark?: MangaBookmark;
}

const kindLabel = (item: MediaItem) =>
  item.kind === "anime"
    ? "Anime"
    : item.kind === "movie"
      ? "Film"
      : item.kind === "tv"
        ? "TV show"
        : null;
const facts = (...parts: (string | number | false | null | undefined)[]) =>
  parts.filter(Boolean).join(", ");

export function LibraryRoute() {
  const [params] = useSearchParams();
  const requested = params.get("list");
  const list: ListId =
    LISTS.find((entry) => entry.id === requested)?.id ?? "progress";
  const { data: settings } = useSettings();
  const cache = useQueryClient();
  const hub = useAnimeHub(),
    controls = useAnimeHubActions(hub.provider);
  const mine = useMyMedia({ hub, controls, origin: "library", full: true });
  const { workspace, remember } = useScreenReturn();
  const bookmarks = useQuery({
    queryKey: ["manga-bookmarks"],
    queryFn: bridge.manga.bookmarks,
  });
  const device = useDevice();
  const removeSaved = useMutation({
    mutationFn: async (row: Row) => {
      if (row.bookmark)
        await bridge.manga.bookmark(
          row.bookmark.kind,
          row.bookmark.source,
          row.bookmark.book.id,
          false,
        );
      else await bridge.watchlist.remove(row.item!);
    },
    onSuccess: (_, row) =>
      cache.invalidateQueries({
        queryKey: row.bookmark ? ["manga-bookmarks"] : keys.watchlist,
      }),
  });

  const kind: KindFilter =
    params.get("kind") && params.get("kind")! in KINDS
      ? (params.get("kind") as KindFilter)
      : "all";
  const preferred: Order =
    list === "progress"
      ? settings?.appearance.continueWatchingSort === "alphabetical"
        ? "alphabetical"
        : "recent"
      : list === "history"
        ? "recent"
        : settings?.appearance.animeLibrarySort === "alphabetical"
          ? "alphabetical"
          : settings?.appearance.animeLibrarySort === "release"
            ? "release"
            : "recent";
  const chosenOrder = params.get("order");
  const order: Order =
    chosenOrder && chosenOrder in ORDERS ? (chosenOrder as Order) : preferred;
  const patch = (key: string, value: string) => hub.patch({ [key]: value });

  const detailsHref = (item: MediaItem) =>
    item.kind === "anime"
      ? animeDetailLink(item, hub.provider)
      : screenDetailsHref(item);

  /* Titles in the user's lists. Playing something moves it to In progress until
     the user files it somewhere else. */
  const listed = new Map(
    (mine.watchlist.data ?? []).map((row) => [mediaKey(row.ref), row]),
  );
  const animeStatus = new Map(
    mine.model.groups.flatMap((group) =>
      group.items.map((row) => [mediaKey(row.item), group.status] as const),
    ),
  );
  const open = mine.inProgress.entries.filter((entry) => {
    const row = entry.item && listed.get(entry.key);
    return (
      !row ||
      entry.kind === "anime" ||
      row.status === "watching" ||
      entry.updatedAt > row.updatedAt
    );
  });
  const openKeys = new Set(open.map((entry) => entry.key));
  const progressRows = open.map((entry): Row => ({
    key: entry.key,
    kind: entry.kind,
    title: entry.title,
    at: entry.updatedAt,
    year: entry.item?.year,
    item: entry.item,
    art: entry.manga && <MangaCover {...entry.manga} />,
    detail: entry.pending ? "Opening…" : entry.detail,
    href: entry.detailsHref,
    returnKey: `library:${entry.key}`,
    percent: entry.percent,
    action: {
      label: entry.kind === "manga" ? "Read" : "Resume",
      name: entry.label,
      busy: entry.pending,
      run: entry.resume,
    },
    choose:
      !entry.playable && entry.detailsHref
        ? chooseSourceLink(entry.detailsHref)
        : undefined,
    error: entry.error,
    status: listed.has(entry.key)
      ? entry.kind === "anime"
        ? "watching"
        : listed.get(entry.key)!.status
      : undefined,
    entry,
  }));
  const savedRows = [...listed]
    .filter(([key]) => !openKeys.has(key))
    .map(([key, saved]): Row & { status: WatchlistStatus } => {
      const item = saved.snapshot;
      return {
        key,
        kind: item.kind,
        title: item.title,
        at: saved.addedAt,
        year: item.year,
        item,
        detail: facts(item.year, kindLabel(item)),
        href: detailsHref(item),
        returnKey: `library:${key}`,
        status: animeStatus.get(key) ?? saved.status,
        action:
          item.kind === "anime" && mine.canPlay(item)
            ? {
                label: "Play",
                name: `Play ${item.title}`,
                busy: mine.playing(item),
                run: () => mine.play(item),
              }
            : undefined,
        error:
          controls.actions.error &&
          mediaKey(controls.actions.variables.item) === key
            ? controls.actions.error.message
            : undefined,
      };
    });
  const reading = new Set(
    open.flatMap((entry) =>
      entry.manga ? [`${entry.manga.source}:${entry.manga.book.id}`] : [],
    ),
  );
  const mangaRows = (bookmarks.data ?? [])
    .filter((entry) => !reading.has(`${entry.source}:${entry.book.id}`))
    .map((entry): Row => {
      const { book, source } = entry;
      const key = `${entry.kind}:${source}:${book.id}`;
      return {
        key: `bookmark:${key}`,
        kind: "manga",
        title: book.title,
        at: Date.parse(entry.savedAt) || 0,
        art:
          entry.kind === "catalogue" ? (
            <DiscoveryCover
              title={book.title}
              handle={book.cover}
              images={mine.inProgress.images}
              onIssue={() => undefined}
            />
          ) : (
            <MangaCover
              book={book}
              source={source}
              images={mine.inProgress.images}
              lookups={mine.inProgress.lookups}
            />
          ),
        detail: "Manga",
        href: `/manga?${new URLSearchParams(
          entry.kind === "catalogue"
            ? { catalogue: book.id }
            : {
                source,
                bookSource: source,
                book: book.id,
                title: book.title.slice(0, 500),
              },
        )}`,
        returnKey: `library:bookmark:${key}`,
        bookmark: entry,
      };
    });
  const historyRows = [
    ...new Map(
      [...(mine.history.data ?? [])]
        .sort((a, b) => a.watchedAt - b.watchedAt)
        .map((entry) => [mediaKey(entry.ref), entry]),
    ),
  ].map(([key, entry]): Row => ({
    key,
    kind: entry.snapshot.kind,
    title: entry.snapshot.title,
    at: entry.watchedAt,
    year: entry.snapshot.year,
    item: entry.snapshot,
    detail: facts(
      entry.episodeNumber != null && `Episode ${entry.episodeNumber}`,
      watchedOn(entry.watchedAt),
    ),
    href: detailsHref(entry.snapshot),
    returnKey: `library:${key}`,
    status: listed.get(key)?.status,
  }));

  const byList: Record<ListId, Row[]> = {
    progress: [
      ...progressRows,
      ...savedRows.filter((row) => row.status === "watching"),
    ],
    planned: [
      ...savedRows.filter((row) => row.status === "planned"),
      ...mangaRows,
    ],
    completed: savedRows.filter((row) => row.status === "completed"),
    paused: savedRows.filter((row) => row.status === "paused"),
    dropped: savedRows.filter((row) => row.status === "dropped"),
    device: device.matched,
    history: historyRows,
  };
  const visible = (rows: Row[]) =>
    rows
      .filter(
        (row) =>
          (kind === "all" || row.kind === kind) &&
          (!row.item?.isAdult || settings?.privacy.showAdultContent === true),
      )
      .sort((a, b) =>
        order === "alphabetical"
          ? a.title.localeCompare(b.title)
          : order === "release"
            ? (b.year ?? 0) - (a.year ?? 0)
            : b.at - a.at,
      );
  const rows = visible(byList[list]);
  const unmatched = list === "device" ? visible(device.unmatched) : [];
  const pending =
    !settings ||
    (list === "device"
      ? device.isPending
      : list === "history"
        ? mine.history.isPending
        : mine.progressPending ||
          (list === "planned" && bookmarks.isPending) ||
          (list === "progress" && mine.inProgress.isPending && !rows.length));
  const failure =
    list === "device"
      ? device.error
      : list === "history"
        ? mine.history.error
        : mine.failure;
  const busy = controls.status.isPending || removeSaved.isPending;
  const problem =
    controls.status.error ?? removeSaved.error ?? device.play.error;
  const tint = rows.find((row) => row.item && !row.item.isAdult)?.item?.images;

  const card = (row: Row, muted = false) => (
    <LibraryPoster
      key={row.key}
      row={row}
      muted={muted}
      provider={hub.provider}
    >
      {row.href && (
        <Link to={row.href} data-close>
          Open details
        </Link>
      )}
      {row.item && row.status && (
        <StatusField
          item={row.item}
          status={row.status}
          disabled={busy}
          onChange={(status) =>
            controls.status.mutate({ item: row.item!, status })
          }
        />
      )}
      {row.item?.kind === "anime" && list !== "device" && (
        <button
          type="button"
          data-close
          onClick={() => controls.setSaving(row.item!)}
        >
          <ListPlus size={16} aria-hidden="true" /> Add to playlist
        </button>
      )}
      {row.entry && (
        <button
          type="button"
          data-close
          aria-label={`Remove ${row.title} from Continue`}
          disabled={mine.continueShelf.remove.isPending}
          onClick={() => mine.continueShelf.remove.mutate(row.entry!.target)}
        >
          <Trash2 size={16} aria-hidden="true" /> Remove from In progress
        </button>
      )}
      {((row.status && !row.entry) || row.bookmark) && (
        <button
          type="button"
          data-close
          aria-label={`Remove ${row.title} from your list`}
          disabled={busy}
          onClick={() => removeSaved.mutate(row)}
        >
          <Trash2 size={16} aria-hidden="true" /> Remove from your list
        </button>
      )}
    </LibraryPoster>
  );

  return (
    <div
      ref={workspace}
      className="cine-page cine-tinted cine-library"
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
          "[data-screen-return]",
        );
        if (target) remember(target);
      }}
    >
      {(tint?.backdrop ?? tint?.poster) && (
        <div className="cine-ambient" aria-hidden="true">
          <img
            src={(tint?.backdrop ?? tint?.poster)!}
            alt=""
            referrerPolicy="no-referrer"
          />
        </div>
      )}
      <header className="library-head">
        <h1>Library</h1>
        <nav className="library-lists" aria-label="Library lists">
          {LISTS.filter(
            ({ id }) =>
              id !== "dropped" || list === id || byList.dropped.length > 0,
          ).map(({ id, label }) => (
            <Link
              key={id}
              to={`/library?${new URLSearchParams({
                ...(hub.provider && { source: hub.provider }),
                ...(kind !== "all" && { kind }),
                list: id,
              })}`}
              aria-current={list === id ? "page" : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="library-tools">
          <select
            aria-label="Media type"
            value={kind}
            onChange={(event) =>
              patch(
                "kind",
                event.target.value === "all" ? "" : event.target.value,
              )
            }
          >
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort by"
            value={order}
            onChange={(event) => patch("order", event.target.value)}
          >
            {Object.entries(ORDERS).map(([value, label]) => (
              <option key={value} value={value}>
                {value === "recent" &&
                (list === "progress" || list === "history")
                  ? "Last opened first"
                  : label}
              </option>
            ))}
          </select>
        </div>
      </header>

      <div className="cine-sections">
        {list === "progress" && (
          <ContinueShelfNotice shelf={mine.continueShelf} />
        )}
        {problem && (
          <p className="cine-notice" role="alert">
            {problem.message}
          </p>
        )}
        {list === "progress" && mine.inProgress.failed && (
          <p className="cine-notice" role="alert">
            Some titles could not be loaded.{" "}
            <button
              type="button"
              className="cine-link"
              onClick={mine.inProgress.retry}
            >
              Retry titles
            </button>
          </p>
        )}
        {list === "planned" && bookmarks.error && (
          <p className="cine-notice" role="alert">
            Your manga bookmarks could not be loaded.{" "}
            <button
              type="button"
              className="cine-link"
              onClick={() => void bookmarks.refetch()}
            >
              Retry bookmarks
            </button>
          </p>
        )}
        {list === "history" && historyRows.length > 0 && <ClearHistory />}
        {list === "device" && (
          <p className="library-clear">
            <span className="cine-quiet">Found in your library folders.</span>
            <Link to="/settings?section=library">Manage folders</Link>
          </p>
        )}
        {failure ? (
          <Empty title="Your library could not be read" body={failure.message}>
            <button
              type="button"
              onClick={() => {
                void cache.invalidateQueries({ queryKey: keys.watchlist });
                void cache.invalidateQueries({ queryKey: keys.history });
                void cache.invalidateQueries({ queryKey: keys.progress });
                void cache.invalidateQueries({ queryKey: keys.libraryEntries });
              }}
            >
              Try again
            </button>
          </Empty>
        ) : pending ? (
          <div
            className="library-grid"
            role="status"
            aria-label="Loading library"
          >
            {Array.from({ length: 12 }, (_, index) => (
              <div key={index} className="library-skeleton" />
            ))}
          </div>
        ) : (
          <>
            {rows.length > 0 && (
              <section className="library-grid" aria-label={labelOf(list)}>
                {rows.map((row) => card(row))}
              </section>
            )}
            {unmatched.length > 0 && (
              <section>
                <div className="cine-section-head library-unmatched">
                  <h2>Needs identifying</h2>
                  <span className="cine-quiet">
                    No catalogue entry was found for these files
                  </span>
                </div>
                <div className="library-grid">
                  {unmatched.map((row) => card(row, true))}
                </div>
              </section>
            )}
            {!rows.length && !unmatched.length && (
              <EmptyList
                list={list}
                kind={byList[list].length > 0 ? kind : "all"}
                onAllKinds={() => patch("kind", "")}
              />
            )}
          </>
        )}
      </div>
      {controls.playlist}
    </div>
  );
}

const labelOf = (list: ListId) =>
  LISTS.find((entry) => entry.id === list)!.label;

function LibraryPoster({
  row,
  muted,
  provider,
  children,
}: {
  row: Row;
  muted: boolean;
  provider: string;
  /** Contents of the "…" menu. */
  children: ReactNode;
}) {
  const art = row.art ?? (row.item && <AnimePoster item={row.item} />);
  const { action } = row;
  return (
    <article
      className="cine-poster library-poster"
      data-kind={row.kind}
      data-muted={muted || undefined}
    >
      <div className="cine-pic">
        {row.href ? (
          <Link
            className="library-art"
            to={row.href}
            state={
              row.kind === "manga" ? { mangaParent: "library" } : undefined
            }
            aria-label={`Details for ${row.title}`}
            data-screen-return={row.returnKey}
          >
            {art}
          </Link>
        ) : (
          <button
            type="button"
            className="library-art"
            aria-label={action?.name}
            aria-busy={action?.busy || undefined}
            disabled={action?.busy}
            data-screen-return={row.returnKey}
            onClick={action?.run}
          >
            {art}
          </button>
        )}
        {row.percent != null && (
          <progress
            className="cine-progress"
            max={1}
            value={row.percent}
            aria-label={`Progress for ${row.title}`}
          />
        )}
        {row.choose ? (
          <Link
            className="library-play"
            to={row.choose}
            aria-label={`Choose a source for ${row.title}`}
          >
            Choose source
          </Link>
        ) : (
          action &&
          (row.href ? (
            <button
              type="button"
              className="library-play"
              aria-label={action.name}
              disabled={action.busy}
              data-screen-return={`${row.returnKey}:play`}
              onClick={action.run}
            >
              <Play size={16} className="fill-current" aria-hidden="true" />
              {action.busy ? "Opening…" : action.label}
            </button>
          ) : (
            <span className="library-play" aria-hidden="true">
              {action.label}
            </span>
          ))
        )}
        <MoreMenu label={`More for ${row.title}`} className="cine-card-more">
          {children}
        </MoreMenu>
      </div>
      {row.href ? (
        <Link
          className="cine-card-name"
          to={row.href}
          state={row.kind === "manga" ? { mangaParent: "library" } : undefined}
          title={row.title}
          data-screen-return={`${row.returnKey}:title`}
        >
          {row.title}
        </Link>
      ) : (
        <span className="cine-card-name" title={row.title}>
          {row.title}
        </span>
      )}
      <p className="cine-card-detail">{row.detail}</p>
      {row.item && <AnimeUnwatchedBadge item={row.item} provider={provider} />}
      {row.error && (
        <p className="cine-card-error" role="alert">
          {row.error}
        </p>
      )}
    </article>
  );
}

/* Files on this machine, grouped into the works they belong to. */
function useDevice() {
  const navigate = useNavigate();
  const openPlayer = usePlayer((state) => state.open);
  const entries = useLibraryEntries();
  const hrefOf = ({ item }: LibraryEntry) =>
    `/media/${item.source}/${item.kind}/${encodeURIComponent(item.sourceId)}`;
  const play = useMutation({
    mutationFn: async (entry: LibraryEntry) => {
      // A single file is unambiguous; anything more is a series, and choosing
      // an episode on someone's behalf is a guess.
      if (entry.files.length > 1) {
        void navigate(hrefOf(entry));
        return;
      }
      const sources = await bridge.media.resolvePlayback(entry.item, "builtin");
      const local = sources.find((source) => source.kind === "file");
      if (!local) throw new Error("No local source resolved for this entry.");
      openPlayer(entry.item, [local]);
    },
  });
  const rows = (matched: boolean) =>
    (entries.data ?? [])
      .filter((entry) => entry.matched === matched)
      .map((entry): Row => {
        const key = entry.files[0]?.id ?? mediaKey(entry.item);
        const count = entry.files.length;
        return {
          key,
          kind: entry.item.kind,
          title: entry.item.title,
          at: Math.max(0, ...entry.files.map((file) => file.addedAt)),
          year: entry.item.year,
          item: entry.item,
          detail: facts(
            count === 1 ? "1 file" : `${count} files`,
            formatBytes(entry.totalBytes),
          ),
          href: matched || count > 1 ? hrefOf(entry) : undefined,
          returnKey: `library:file:${key}`,
          action: {
            label: count > 1 ? "Episodes" : "Play",
            name:
              count > 1
                ? `Choose an episode of ${entry.item.title}`
                : `Play ${entry.item.title}`,
            busy: play.isPending && play.variables === entry,
            run: () => play.mutate(entry),
          },
        };
      });
  return {
    matched: rows(true),
    unmatched: rows(false),
    isPending: entries.isPending,
    error: entries.error,
    play,
  };
}

function ClearHistory() {
  const cache = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const clear = useMutation({
    mutationFn: () => bridge.history.clear(),
    onSuccess: () => cache.invalidateQueries({ queryKey: keys.history }),
  });
  return (
    <div className="library-clear">
      {confirming ? (
        <>
          <span>Clear everything in your history? This cannot be undone.</span>
          <button
            type="button"
            autoFocus
            disabled={clear.isPending}
            onClick={() => clear.mutate()}
          >
            Clear history
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </>
      ) : (
        <>
          <span className="cine-quiet">Kept on this computer.</span>
          <button type="button" onClick={() => setConfirming(true)}>
            Clear history…
          </button>
        </>
      )}
      {clear.error && <span role="alert">{clear.error.message}</span>}
    </div>
  );
}

function Empty({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <section className="library-empty">
      <h2>{title}</h2>
      <p>{body}</p>
      {children}
    </section>
  );
}

function EmptyList({
  list,
  kind,
  onAllKinds,
}: {
  list: ListId;
  /** The filter that hides everything, or "all" when the list is truly empty. */
  kind: KindFilter;
  onAllKinds: () => void;
}) {
  if (kind !== "all")
    return (
      <Empty
        title={`No ${KINDS[kind] === "Anime" || KINDS[kind] === "TV shows" ? KINDS[kind].replace("Anime", "anime") : KINDS[kind].toLowerCase()} here`}
        body={`Nothing in ${labelOf(list)} matches this filter.`}
      >
        <button type="button" onClick={onAllKinds}>
          Show all media
        </button>
      </Empty>
    );
  if (list === "device")
    return (
      <Empty
        title="No files yet"
        body="Add a media folder in Settings and run a scan. Films and episodes on this computer then appear here."
      >
        <Link to="/settings">Open settings</Link>
      </Empty>
    );
  const text: Record<Exclude<ListId, "device">, [string, string]> = {
    progress: [
      "Nothing in progress",
      "Start an episode, a film or a manga chapter and it waits for you here.",
    ],
    planned: [
      "Nothing planned yet",
      "Save a title to Watch later, or bookmark a manga, and it appears here.",
    ],
    completed: [
      "Nothing finished yet",
      "Mark a title as Completed from its menu to keep it here.",
    ],
    paused: [
      "Nothing on hold",
      "Set a title to On hold from its menu to take a break from it.",
    ],
    dropped: ["Nothing dropped", "Titles you give up on are kept here."],
    history: [
      "Nothing watched yet",
      "What you play is recorded here, on this computer only.",
    ],
  };
  return (
    <Empty title={text[list][0]} body={text[list][1]}>
      <Link to="/anime">Find something to watch</Link>
    </Empty>
  );
}

function watchedOn(at: number) {
  const date = new Date(at);
  const day = (value: Date) => new Date(value).setHours(0, 0, 0, 0);
  const days = Math.round((day(new Date()) - day(date)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== new Date().getFullYear() && {
      year: "numeric",
    }),
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}
