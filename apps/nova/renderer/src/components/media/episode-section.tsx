import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCheck,
  Download,
  Play,
  RotateCcw,
  Search,
  Undo2,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { PlaybackSource, WatchProgress } from "@vestra/types";
import type { EpisodeRow } from "../../../../shared/episodes";
import type { EpisodeStatus } from "./use-episode-status";
import "./episodes.css";

/** Below this an episode is an accidental open, not somewhere to return to. */
export const MIN_PROGRESS = 0.01;

/** Rows shown at once; longer shows get a row of ranges. */
const RANGE = 100;

export interface EpisodeView extends EpisodeRow {
  /** Its own title, or null when only the number is known. */
  name: string | null;
  text: string | null;
  still: string | null;
  seconds: number | null;
  aired: string | null;
  /** When it comes out, for an episode nothing can play yet. */
  airs: string | null;
  watched: boolean;
  /** Started and not finished. */
  partial: boolean;
  percent: number;
  startAt: number;
  minutesLeft: number;
  bookmarked: boolean;
}

export const episodeLabel = (row: Pick<EpisodeRow, "number" | "entry">) =>
  row.number == null
    ? (row.entry?.label ?? row.entry?.fileName ?? "Extra")
    : `Episode ${row.number}`;

/** "Episode 3", "Ep 3" and "3" say no more than the number already does. */
const saysMore = (label: string | null | undefined, number: number | null) =>
  !!label &&
  !(number != null && /^(ep(isode)?\.?\s*)?\d+(\.\d+)?$/i.test(label.trim()));

const dateOf = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const date = new Date(year!, (month ?? 1) - 1, day ?? 1);
  return Number.isNaN(date.getTime()) ? null : date;
};
const longDate = (date: Date) =>
  date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

export function viewEpisode(
  row: EpisodeRow,
  options: {
    watch: WatchProgress | null;
    bookmarked: boolean;
    /** Leaves out titles, summaries and stills. */
    spoilers?: boolean;
    hideFileName?: boolean;
    hideSummary?: boolean;
    /** Used when nothing says how long this one is. */
    typicalSeconds?: number | null;
    still?: string | null;
    seconds?: number | null;
    airs?: string | null;
  },
): EpisodeView {
  const { watch } = options;
  const watched = !!watch?.completed;
  const partial = !!watch && !watched && watch.percent >= MIN_PROGRESS;
  const date = row.info?.airDate ? dateOf(row.info.airDate) : null;
  const ahead = !!date && date.getTime() > Date.now() && !row.entry;
  const label = row.entry?.label;
  return {
    ...row,
    name: options.spoilers
      ? null
      : (row.info?.title ??
        (!options.hideFileName &&
        row.number != null &&
        saysMore(label, row.number)
          ? label!
          : null)),
    text:
      options.spoilers || options.hideSummary
        ? null
        : (row.info?.overview ?? null),
    still: options.spoilers ? null : (options.still ?? row.info?.still ?? null),
    seconds:
      options.seconds ??
      row.info?.durationSeconds ??
      // Marking by hand is saved as one second long.
      (watch && watch.durationSeconds > 60 ? watch.durationSeconds : null) ??
      options.typicalSeconds ??
      null,
    aired: date && !ahead ? longDate(date) : null,
    airs: options.airs ?? (ahead ? longDate(date) : null),
    watched,
    partial,
    percent: watch?.percent ?? 0,
    startAt: partial ? watch.positionSeconds : 0,
    minutesLeft: watch
      ? Math.max(
          1,
          Math.round((watch.durationSeconds - watch.positionSeconds) / 60),
        )
      : 0,
    bookmarked: options.bookmarked,
  };
}

/**
 * Where the main button goes: the unfinished episode opened last, then the
 * first one not watched, then the start.
 */
export function nextEpisode(
  views: EpisodeView[],
  watchOf: (row: EpisodeRow) => WatchProgress | null,
): EpisodeView | null {
  const out = views.filter((view) => !view.airs);
  const started = out
    .filter((view) => view.partial)
    .sort(
      (a, b) => (watchOf(b)?.updatedAt ?? 0) - (watchOf(a)?.updatedAt ?? 0),
    );
  return started[0] ?? out.find((view) => !view.watched) ?? out[0] ?? null;
}

const minutes = (seconds: number) =>
  `${Math.max(1, Math.round(seconds / 60))} min`;

const heading = (view: EpisodeView) =>
  view.name
    ? view.number == null
      ? view.name
      : `${view.number}. ${view.name}`
    : episodeLabel(view);

export interface EpisodeDownload {
  busy: boolean;
  disabled: boolean;
  start: () => void;
}

/** The episodes of a show: a preview of one beside the list of all of them. */
export function EpisodeSection({
  id,
  views,
  next,
  loading,
  artwork,
  blurredArtwork,
  season,
  playing,
  finding,
  status,
  onPlay,
  onWarm,
  downloadOf,
  notice,
  empty,
  children,
}: {
  id: string;
  views: EpisodeView[];
  next: EpisodeView | null;
  loading: boolean;
  /** Shown in the preview when an episode has no picture of its own. */
  artwork: string | null;
  blurredArtwork?: boolean;
  season?: {
    value: number;
    options: number[];
    onChange: (season: number) => void;
  };
  /** Key of the episode in the player. */
  playing: string | null;
  /** Key of the episode a source is being found for. */
  finding: string | null;
  status: EpisodeStatus;
  onPlay: (view: EpisodeView, startAt: number) => void;
  onWarm?: (entry: PlaybackSource) => void;
  downloadOf?: (view: EpisodeView) => EpisodeDownload | null;
  /** Anything about playing that needs saying, above the list. */
  notice?: ReactNode;
  /** Shown in place of the list when there is nothing in it. */
  empty: ReactNode;
  children?: ReactNode;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [range, setRange] = useState<number | null>(null);
  const [showWatched, setShowWatched] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [newest, setNewest] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const list = useRef<HTMLOListElement>(null);
  const reset = () => {
    setRange(null);
    setSelected(null);
    setShowWatched(false);
  };
  // Coming back from the player, follow on from what was just watched.
  const wasPlaying = useRef(playing);
  useEffect(() => {
    if (wasPlaying.current && !playing) reset();
    wasPlaying.current = playing;
  }, [playing]);

  const needle = query.trim().toLowerCase();
  const filtering = !!needle || filter !== "all" || newest;
  const shown = views.filter(
    (view) =>
      (!needle ||
        `${view.number ?? ""} ${heading(view)}`
          .toLowerCase()
          .includes(needle)) &&
      (filter === "unwatched"
        ? !view.watched && !view.airs
        : filter === "bookmarked"
          ? view.bookmarked
          : true),
  );
  if (newest) shown.reverse();
  const ranges = Array.from(
    { length: Math.ceil(shown.length / RANGE) },
    (_, at) => shown.slice(at * RANGE, (at + 1) * RANGE),
  );
  const holding = (key: string | undefined | null) =>
    ranges.findIndex((rows) => rows.some((row) => row.key === key));
  const activeRange = Math.min(
    range ?? Math.max(0, holding(next?.key)),
    Math.max(0, ranges.length - 1),
  );
  const rows = ranges[activeRange] ?? [];
  // Everything already watched before the next episode waits behind a button.
  const upTo = filtering ? 0 : rows.findIndex((row) => row.key === next?.key);
  const behind =
    upTo > 1 && rows.slice(0, upTo).every((row) => row.watched) ? upTo : 0;
  const visible = showWatched ? rows : rows.slice(behind);
  const preview =
    rows.find((row) => row.key === selected) ??
    rows.find((row) => row.key === next?.key) ??
    visible[0] ??
    null;

  const out = views.filter((view) => !view.airs);
  const watchedCount = out.filter((view) => view.watched).length;
  const problem = status.mark.error ?? status.bookmark.error;
  const usable = (url: string | null) =>
    url && !failed.includes(url) ? url : null;
  const lose = (url: string) => setFailed((urls) => [...urls, url]);

  return (
    <section
      className="cine-section episodes"
      id={id}
      aria-labelledby={`${id}-title`}
    >
      <div className="cine-section-head">
        <h2 id={`${id}-title`}>Episodes</h2>
        {out.length > 0 && (
          <p className="cine-quiet">
            {watchedCount
              ? `${watchedCount} of ${out.length} watched`
              : `${out.length} ${out.length === 1 ? "episode" : "episodes"}`}
          </p>
        )}
        <div className="cine-section-tools">
          {season && season.options.length > 1 && (
            <label className="cine-source">
              <span className="sr-only">Season</span>
              <select
                aria-label="Season"
                value={season.value}
                onChange={(event) => {
                  reset();
                  season.onChange(Number(event.target.value));
                }}
              >
                {season.options.map((number) => (
                  <option key={number} value={number}>
                    {number === 0 ? "Specials" : `Season ${number}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {views.length > 1 && (
            <button
              type="button"
              className="cine-tool"
              aria-label="Find or filter episodes"
              title="Find or filter episodes"
              aria-expanded={findOpen || filtering}
              onClick={() => setFindOpen((open) => !open)}
            >
              <Search size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {views.length > 1 && (findOpen || filtering) && (
        <div className="cine-filters">
          <input
            type="search"
            aria-label="Find episode"
            placeholder="Episode number or title"
            value={query}
            autoFocus
            onChange={(event) => {
              setQuery(event.target.value);
              reset();
            }}
          />
          <select
            aria-label="Show"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              reset();
            }}
          >
            <option value="all">All episodes</option>
            <option value="unwatched">Unwatched</option>
            <option value="bookmarked">Bookmarked</option>
          </select>
          <select
            aria-label="Order"
            value={newest ? "newest" : "oldest"}
            onChange={(event) => {
              setNewest(event.target.value === "newest");
              reset();
            }}
          >
            <option value="oldest">First to last</option>
            <option value="newest">Last to first</option>
          </select>
          <button
            type="button"
            className="cine-link"
            disabled={
              status.mark.isPending ||
              !shown.some((view) => !view.airs && !view.watched)
            }
            onClick={() =>
              status.mark.mutate({
                rows: shown.filter((view) => !view.airs && !view.watched),
                watched: true,
              })
            }
          >
            <CheckCheck size={17} aria-hidden="true" />
            Mark these watched
          </button>
        </div>
      )}
      {notice}
      {problem && (
        <p role="alert" className="cine-notice">
          {problem.message}
        </p>
      )}
      {status.failed && (
        <p role="alert" className="cine-notice">
          What you have watched could not be loaded.
          <button type="button" className="cine-link" onClick={status.retry}>
            Try again
          </button>
        </p>
      )}
      {loading && !views.length ? (
        <EpisodeSkeleton />
      ) : !views.length ? (
        empty
      ) : !shown.length ? (
        <div className="anime-message">
          <h3>
            {needle
              ? "No episodes match your search"
              : filter === "bookmarked"
                ? "No episodes bookmarked yet"
                : "Every episode has been watched"}
          </h3>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFilter("all");
              setNewest(false);
              reset();
            }}
          >
            Show all episodes
          </button>
        </div>
      ) : (
        <>
          {ranges.length > 1 && (
            <div
              className="cine-ranges"
              role="group"
              aria-label="Episode range"
            >
              {ranges.map((group, at) => (
                <button
                  key={at}
                  type="button"
                  aria-pressed={at === activeRange}
                  onClick={() => {
                    reset();
                    setRange(at);
                  }}
                >
                  {group[0]!.number ?? at * RANGE + 1} to{" "}
                  {group.at(-1)!.number ?? at * RANGE + group.length}
                </button>
              ))}
            </div>
          )}
          <div className="episodes-grid">
            {preview && (
              <Preview
                key={preview.key}
                view={preview}
                image={usable(preview.still) ?? usable(artwork)}
                blurred={!usable(preview.still) && blurredArtwork}
                onLose={lose}
                playing={preview.key === playing}
                finding={preview.key === finding}
                waiting={finding !== null}
                status={status}
                download={downloadOf?.(preview) ?? null}
                onWarm={onWarm}
                onPlay={onPlay}
              />
            )}
            <div>
              {behind > 0 && !showWatched && (
                <button
                  type="button"
                  className="episodes-watched"
                  onClick={() => {
                    setShowWatched(true);
                    requestAnimationFrame(() =>
                      list.current
                        ?.querySelector("button")
                        ?.focus({ preventScroll: true }),
                    );
                  }}
                >
                  Show {behind} watched episodes
                </button>
              )}
              <ol className="episodes-list" ref={list}>
                {visible.map((view) => {
                  const still = usable(view.still);
                  return (
                    <li key={view.key}>
                      <button
                        type="button"
                        className="episode-row"
                        aria-current={view === preview || undefined}
                        data-watched={view.watched || undefined}
                        onClick={() => setSelected(view.key)}
                        onDoubleClick={() => {
                          if (!view.airs) onPlay(view, view.startAt);
                        }}
                      >
                        <span className="episode-thumb" aria-hidden="true">
                          {still && (
                            <img
                              src={still}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() => lose(still)}
                            />
                          )}
                          <span>{view.number ?? <Play size={22} />}</span>
                          {view.partial && (
                            <progress max={1} value={view.percent} />
                          )}
                        </span>
                        <span className="episode-copy">
                          <strong>{heading(view)}</strong>
                          <small>
                            {view.key === playing
                              ? "Playing now"
                              : view.airs
                                ? `Airs ${view.airs}`
                                : view.watched
                                  ? "Watched"
                                  : view.partial
                                    ? `${view.minutesLeft} min left`
                                    : view.seconds
                                      ? minutes(view.seconds)
                                      : "Not watched"}
                          </small>
                        </span>
                        {view.bookmarked && (
                          <Bookmark
                            size={16}
                            className="fill-current"
                            aria-label="Bookmarked"
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </>
      )}
      {children}
    </section>
  );
}

function Preview({
  view,
  image,
  blurred,
  onLose,
  playing,
  finding,
  waiting,
  status,
  download,
  onWarm,
  onPlay,
}: {
  view: EpisodeView;
  image: string | null;
  blurred?: boolean;
  onLose: (url: string) => void;
  playing: boolean;
  finding: boolean;
  waiting: boolean;
  status: EpisodeStatus;
  download: EpisodeDownload | null;
  onWarm?: (entry: PlaybackSource) => void;
  onPlay: (view: EpisodeView, startAt: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const title = useId();
  const what = episodeLabel(view);
  const facts = [
    view.aired && `Aired ${view.aired}`,
    view.airs && `Airs ${view.airs}`,
    view.seconds && minutes(view.seconds),
    playing ? "Playing now" : view.watched && "Watched",
  ].filter(Boolean);
  const warm = () => {
    if (view.entry) onWarm?.(view.entry);
  };
  const play = () => onPlay(view, view.startAt);
  const long = (view.text?.length ?? 0) > 260;
  return (
    <div className="episode-preview" role="group" aria-labelledby={title}>
      <button
        type="button"
        className="episode-still"
        tabIndex={-1}
        aria-hidden="true"
        disabled={waiting || !!view.airs}
        onPointerEnter={warm}
        onClick={play}
      >
        {image ? (
          <img
            src={image}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            data-blurred={blurred || undefined}
            onError={() => onLose(image)}
          />
        ) : (
          <span className="episode-still-number">{view.number ?? ""}</span>
        )}
        {!view.airs && (
          <span className="episode-still-play">
            <Play size={26} className="fill-current" />
          </span>
        )}
        {view.partial && <progress max={1} value={view.percent} />}
      </button>
      <h3 id={title}>{heading(view)}</h3>
      {facts.length > 0 && <p className="episode-facts">{facts.join(", ")}</p>}
      {view.text && (
        <>
          <p
            className="episode-text"
            data-clamped={(long && !expanded) || undefined}
            data-selectable
          >
            {view.text}
          </p>
          {long && (
            <button
              type="button"
              className="cine-more-text"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? "Show less" : "Read more"}
            </button>
          )}
        </>
      )}
      <div className="episode-actions">
        <button
          type="button"
          className="cine-pill"
          disabled={waiting || !!view.airs}
          aria-label={
            finding || view.airs
              ? undefined
              : view.partial
                ? `Resume ${what}, ${view.minutesLeft} min left`
                : `${view.watched ? "Watch" : "Play"} ${what}${view.watched ? " again" : ""}`
          }
          onPointerEnter={warm}
          onFocus={warm}
          onClick={play}
        >
          {!finding && !view.airs && (
            <Play size={19} className="fill-current" aria-hidden="true" />
          )}
          {finding
            ? "Finding a source…"
            : view.airs
              ? "Not out yet"
              : view.partial
                ? `Resume, ${view.minutesLeft} min left`
                : view.watched
                  ? "Watch again"
                  : `Play ${view.number == null ? "this" : `episode ${view.number}`}`}
        </button>
        {view.partial && (
          <button
            type="button"
            className="episode-action"
            aria-label={`Start ${what} from the beginning`}
            title="Start from the beginning"
            disabled={waiting}
            onClick={() => onPlay(view, 0)}
          >
            <RotateCcw size={19} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="episode-action"
          aria-label={`Bookmark ${what}`}
          title={view.bookmarked ? "Remove bookmark" : "Bookmark"}
          aria-pressed={view.bookmarked}
          disabled={status.pending || status.bookmark.isPending}
          onClick={() => status.bookmark.mutate(view)}
        >
          {view.bookmarked ? (
            <BookmarkCheck size={19} aria-hidden="true" />
          ) : (
            <Bookmark size={19} aria-hidden="true" />
          )}
        </button>
        {!view.airs && (
          <button
            type="button"
            className="episode-action"
            aria-label={
              view.watched ? `Mark ${what} not watched` : `Mark ${what} watched`
            }
            title={view.watched ? "Mark as not watched" : "Mark as watched"}
            disabled={status.pending || status.mark.isPending}
            onClick={() =>
              status.mark.mutate({ rows: [view], watched: !view.watched })
            }
          >
            {view.watched ? (
              <Undo2 size={19} aria-hidden="true" />
            ) : (
              <Check size={19} aria-hidden="true" />
            )}
          </button>
        )}
        {download && (
          <button
            type="button"
            className="episode-action"
            aria-label={`Download ${what}`}
            title={download.busy ? "Downloading…" : "Download to watch offline"}
            disabled={download.disabled}
            onClick={download.start}
          >
            <Download size={19} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

function EpisodeSkeleton() {
  return (
    <div
      className="episodes-grid episodes-loading"
      role="status"
      aria-label="Loading episodes"
    >
      <div>
        <i className="episode-still" />
      </div>
      <div className="episodes-list">
        {Array.from({ length: 5 }, (_, at) => (
          <i key={at} />
        ))}
      </div>
    </div>
  );
}
