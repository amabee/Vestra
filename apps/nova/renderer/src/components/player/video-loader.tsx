import "./video-loader.css";

const known = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Shared by the catalogue surface and the transparent window above native video. */
export function VideoLoader({
  bufferedSeconds,
  downloadBytesPerSecond,
  buffering = false,
  title,
  episodeLabel,
}: {
  bufferedSeconds?: number | null;
  downloadBytesPerSecond?: number | null;
  buffering?: boolean;
  title?: string;
  episodeLabel?: string | null;
}) {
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
          {buffering ? "Buffering" : "Loading video"}
        </p>
      </div>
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
