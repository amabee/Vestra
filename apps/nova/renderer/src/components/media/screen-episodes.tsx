import {
  Bookmark,
  BookmarkCheck,
  Check,
  Play,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { formatDuration } from "@vestra/core/format";
import type { PlaybackSource, WatchProgress } from "@vestra/types";

import { MoreMenu } from "@/components/ui/more-menu";

/** Below this an entry is an accidental open, not somewhere to return to. */
export const MIN_PROGRESS = 0.01;

export interface EpisodeView {
  source: PlaybackSource;
  /** Index into the play queue, not the episode number. */
  index: number;
  /** Storage key shared by progress and bookmarks. */
  key: string;
  watch: WatchProgress | null;
  bookmarked: boolean;
  title: string;
  /** True when the title is more than "Episode 3". */
  named: boolean;
  number: string;
  overview: string | null;
  /** Runtime of the file itself, once it has been read. */
  runtimeSeconds: number | null;
  /** Still frame of this episode, or null until one is known. */
  still: string | null;
}

export interface EpisodeHandlers {
  onPlay: (entry: EpisodeView, startAt: number) => void;
  onBookmark: (entry: EpisodeView) => void;
  onWatched: (entry: EpisodeView, watched: boolean) => void;
}

function describe({ watch, runtimeSeconds }: EpisodeView) {
  const watched = watch?.completed ?? false;
  const partial = !!watch && !watched && watch.percent >= MIN_PROGRESS;
  const left = watch
    ? Math.max(0, watch.durationSeconds - watch.positionSeconds)
    : 0;
  return {
    watched,
    partial,
    startAt: partial ? Math.floor(watch.positionSeconds) : 0,
    status: watched
      ? "Watched"
      : partial
        ? `${Math.max(1, Math.round(left / 60))} min left`
        : runtimeSeconds
          ? `${Math.max(1, Math.round(runtimeSeconds / 60))} min`
          : "Not watched",
  };
}

/** Numbers first: the quickest way through a long season. */
export function EpisodeTiles({
  entries,
  next,
  onPlay,
  onBookmark,
  onWatched,
}: EpisodeHandlers & { entries: EpisodeView[]; next?: EpisodeView | null }) {
  return (
    <ol className="cine-episodes">
      {entries.map((entry) => {
        const { watched, partial, startAt, status } = describe(entry);
        return (
          <li
            key={entry.source.locator}
            className="cine-episode screen-episode"
            data-state={watched ? "watched" : partial ? "partial" : "ready"}
            data-next={entry === next ? "" : undefined}
          >
            <button
              type="button"
              className="cine-episode-play"
              aria-label={`${partial ? "Resume" : "Play"} ${entry.title}`}
              title={entry.named ? entry.title : undefined}
              onClick={() => onPlay(entry, startAt)}
            >
              <strong>{entry.number}</strong>
              <span>{status}</span>
            </button>
            {partial && (
              <progress
                max={1}
                value={entry.watch?.percent}
                aria-label={`Progress in ${entry.title}`}
              />
            )}
            {entry.bookmarked && (
              <Bookmark
                size={15}
                className="cine-episode-mark fill-current"
                aria-hidden="true"
              />
            )}
            <MoreMenu
              label={`More for ${entry.title}`}
              className="cine-episode-more"
            >
              {partial && (
                <button
                  type="button"
                  data-close
                  onClick={() => onPlay(entry, 0)}
                >
                  <RotateCcw size={16} aria-hidden="true" />
                  Start from the beginning
                </button>
              )}
              <button
                type="button"
                data-close
                onClick={() => onWatched(entry, !watched)}
              >
                {watched ? (
                  <Undo2 size={16} aria-hidden="true" />
                ) : (
                  <Check size={16} aria-hidden="true" />
                )}
                {watched ? "Mark as not watched" : "Mark as watched"}
              </button>
              <button
                type="button"
                data-close
                onClick={() => onBookmark(entry)}
              >
                {entry.bookmarked ? (
                  <BookmarkCheck size={16} aria-hidden="true" />
                ) : (
                  <Bookmark size={16} aria-hidden="true" />
                )}
                {entry.bookmarked ? "Remove bookmark" : "Bookmark"}
              </button>
            </MoreMenu>
          </li>
        );
      })}
    </ol>
  );
}

/** Stills, titles and file names, for episodes that have them. */
export function EpisodeRows({
  entries,
  artwork,
  film = false,
  hideSummary = false,
  onPlay,
  onBookmark,
  onWatched,
}: EpisodeHandlers & {
  entries: EpisodeView[];
  /** Shown faintly where an episode has no still of its own. */
  artwork: string | null;
  film?: boolean;
  hideSummary?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  return (
    <ol className="anime-episode-list">
      {entries.map((entry) => {
        const { watched, partial, startAt, status } = describe(entry);
        const still =
          entry.still && !failed.includes(entry.still) ? entry.still : null;
        const image =
          still ?? (artwork && !failed.includes(artwork) ? artwork : null);
        const play = () => onPlay(entry, startAt);
        const { fileName } = entry.source;
        const percent = Math.round((entry.watch?.percent ?? 0) * 100);
        return (
          <li key={entry.source.locator} className="screen-episode">
            <button
              type="button"
              className="anime-episode-thumb"
              tabIndex={-1}
              aria-hidden="true"
              onClick={play}
            >
              {image && (
                <img
                  className={still || film ? undefined : "anime-series-art"}
                  src={image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setFailed((urls) => [...urls, image])}
                />
              )}
              <Play size={20} className="anime-thumb-play fill-current" />
              {!!entry.runtimeSeconds && (
                <span className="anime-card-runtime">
                  {formatDuration(entry.runtimeSeconds)}
                </span>
              )}
              {partial && (
                <span
                  className="anime-episode-progress"
                  style={{ width: `${percent}%` }}
                />
              )}
            </button>
            <div className="anime-episode-name">
              <h3>{entry.title}</h3>
              <span>
                {[
                  !film && entry.named && `Episode ${Number(entry.number)}`,
                  watched || partial ? status : "Not watched",
                ]
                  .filter(Boolean)
                  .map((part, at) => (at ? String(part).toLowerCase() : part))
                  .join(", ")}
              </span>
              {fileName && fileName !== entry.title && (
                <span className="screen-file" title={fileName}>
                  {fileName}
                </span>
              )}
              {entry.overview && !hideSummary && (
                <p className="anime-episode-description">{entry.overview}</p>
              )}
            </div>
            <div className="anime-row-actions">
              {partial && (
                <button
                  type="button"
                  aria-label={`Start ${entry.title} over`}
                  title="Start from the beginning"
                  onClick={() => onPlay(entry, 0)}
                >
                  <RotateCcw size={17} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label={
                  entry.bookmarked
                    ? `Remove bookmark from ${entry.title}`
                    : `Bookmark ${entry.title}`
                }
                title={entry.bookmarked ? "Remove bookmark" : "Bookmark"}
                aria-pressed={entry.bookmarked}
                onClick={() => onBookmark(entry)}
              >
                {entry.bookmarked ? (
                  <BookmarkCheck size={17} aria-hidden="true" />
                ) : (
                  <Bookmark size={17} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label={
                  watched
                    ? `Mark ${entry.title} unwatched`
                    : `Mark ${entry.title} watched`
                }
                title={watched ? "Mark as not watched" : "Mark as watched"}
                aria-pressed={watched}
                onClick={() => onWatched(entry, !watched)}
              >
                {watched ? (
                  <Undo2 size={17} aria-hidden="true" />
                ) : (
                  <Check size={17} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className="anime-play-episode"
                aria-label={`${partial ? "Resume" : "Play"} ${entry.title}`}
                onClick={play}
              >
                <Play size={15} className="fill-current" aria-hidden="true" />
                <span>{partial ? "Resume" : "Play"}</span>
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
