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
import type { WatchProgress } from "@vestra/types";
import type { EpisodeRow } from "../../../../shared/episodes";
import { MIN_PROGRESS } from "./episode-section";
import type { EpisodeStatus } from "./use-episode-status";

export interface FilmVersion {
  row: EpisodeRow;
  watch: WatchProgress | null;
  bookmarked: boolean;
  title: string;
  /** Runtime and still frame of the file itself, once they have been read. */
  seconds: number | null;
  still: string | null;
}

/** The videos a source has for a film. Usually one, sometimes several cuts. */
export function FilmVersions({
  versions,
  artwork,
  status,
  onPlay,
}: {
  versions: FilmVersion[];
  /** Shown where a version has no still of its own. */
  artwork: string | null;
  status: EpisodeStatus;
  onPlay: (version: FilmVersion, startAt: number) => void;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  return (
    <ol className="anime-episode-list">
      {versions.map((version) => {
        const { row, watch, title } = version;
        const watched = !!watch?.completed;
        const partial = !!watch && !watched && watch.percent >= MIN_PROGRESS;
        const image =
          [version.still, artwork].find(
            (url) => url && !failed.includes(url),
          ) ?? null;
        const play = () => onPlay(version, partial ? watch.positionSeconds : 0);
        const fileName = row.entry?.fileName;
        return (
          <li key={row.key} className="screen-episode">
            <button
              type="button"
              className="anime-episode-thumb"
              tabIndex={-1}
              aria-hidden="true"
              onClick={play}
            >
              {image && (
                <img
                  src={image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setFailed((urls) => [...urls, image])}
                />
              )}
              <Play size={20} className="anime-thumb-play fill-current" />
              {!!version.seconds && (
                <span className="anime-card-runtime">
                  {formatDuration(version.seconds)}
                </span>
              )}
              {partial && (
                <span
                  className="anime-episode-progress"
                  style={{ width: `${Math.round(watch.percent * 100)}%` }}
                />
              )}
            </button>
            <div className="anime-episode-name">
              <h3>{title}</h3>
              <span>
                {watched
                  ? "Watched"
                  : partial
                    ? `${Math.max(1, Math.round((watch.durationSeconds - watch.positionSeconds) / 60))} min left`
                    : "Not watched"}
              </span>
              {fileName && fileName !== title && (
                <span className="screen-file" title={fileName}>
                  {fileName}
                </span>
              )}
            </div>
            <div className="anime-row-actions">
              {partial && (
                <button
                  type="button"
                  aria-label={`Start ${title} over`}
                  title="Start from the beginning"
                  onClick={() => onPlay(version, 0)}
                >
                  <RotateCcw size={17} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                aria-label={`Bookmark ${title}`}
                title={version.bookmarked ? "Remove bookmark" : "Bookmark"}
                aria-pressed={version.bookmarked}
                disabled={status.bookmark.isPending}
                onClick={() => status.bookmark.mutate(row)}
              >
                {version.bookmarked ? (
                  <BookmarkCheck size={17} aria-hidden="true" />
                ) : (
                  <Bookmark size={17} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label={`Mark ${title} ${watched ? "not watched" : "watched"}`}
                title={watched ? "Mark as not watched" : "Mark as watched"}
                disabled={status.mark.isPending}
                onClick={() =>
                  status.mark.mutate({ rows: [row], watched: !watched })
                }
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
                aria-label={`${partial ? "Resume" : "Play"} ${title}`}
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
