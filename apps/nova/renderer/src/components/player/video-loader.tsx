import { useEffect, useState, type ReactNode } from "react";

import "./video-loader.css";

/** Most videos open well within this. After it, waiting becomes a choice. */
const SLOW_AFTER_MS = 8_000;

const known = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Shared by the catalogue surface and the transparent window above native video. */
export function VideoLoader({
  bufferedSeconds,
  downloadBytesPerSecond,
  buffering = false,
  title,
  episodeLabel,
  movesOn = false,
  actions,
}: {
  bufferedSeconds?: number | null;
  downloadBytesPerSecond?: number | null;
  buffering?: boolean;
  title?: string;
  episodeLabel?: string | null;
  /** Another source is tried without asking if this one does not start. */
  movesOn?: boolean;
  /** What to do instead of waiting, offered once opening is slow. */
  actions?: ReactNode;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (buffering) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [buffering]);
  const waiting = slow && !buffering;
  return (
    <div
      className={`video-loader ${buffering ? "video-loader--buffering" : "video-loader--opening"}`}
    >
      {buffering ? (
        <span className="video-loader-ring" aria-hidden="true" />
      ) : null}
      <div role="status" aria-atomic="true">
        {title && !buffering ? (
          <p className="video-loader-title">{title}</p>
        ) : null}
        {episodeLabel && !buffering ? (
          <p className="video-loader-episode">{episodeLabel}</p>
        ) : null}
        {buffering ? null : (
          <span className="video-loader-track" aria-hidden="true">
            <span />
          </span>
        )}
        <p className="video-loader-label">
          {buffering
            ? "Buffering"
            : !waiting
              ? "Loading video"
              : movesOn
                ? "This source is slow. If it does not start soon, the next one is tried."
                : "This source is slow. You can keep waiting or choose another."}
        </p>
      </div>
      {waiting && actions ? (
        <div className="player-actions">{actions}</div>
      ) : null}
      {known(bufferedSeconds) || known(downloadBytesPerSecond) ? (
        <p className="video-loader-health">
          {known(bufferedSeconds) ? (
            <span>{bufferedSeconds.toFixed(1)} s ready</span>
          ) : null}
          {known(downloadBytesPerSecond) ? (
            <span>{(downloadBytesPerSecond / 1048576).toFixed(1)} MB/s</span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
