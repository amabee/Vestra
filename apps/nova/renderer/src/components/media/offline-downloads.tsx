import { useMutation, useQuery } from "@tanstack/react-query";
import { BookOpen, Film, Play, RefreshCw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import mascot from "../../resources/icon/mascot.png";
import { bridge } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import {
  OFFLINE_MANGA_SOURCE,
  type OfflineDownload,
  type OfflineDownloadFile,
} from "../../../../shared/offline-downloads";
import { DeleteDownload, useRefreshSaved } from "./delete-download";

export const offlineDownloadsKey = ["offline-downloads"];

export function useOfflineDownloads() {
  return useQuery({
    queryKey: offlineDownloadsKey,
    queryFn: bridge.torrents.offlineList,
    retry: false,
    staleTime: 0,
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
  });
}

/** Episodes and chapters saved on this computer. */
export function OfflineDownloads() {
  const downloads = useOfflineDownloads();
  const video = useMutation({
    mutationFn: bridge.torrents.offlineVideo,
    onError: () => void downloads.refetch(),
  });
  const refresh = useRefreshSaved();
  const heading = useRef<HTMLHeadingElement>(null);
  const [deleting, setDeleting] = useState<{
    download: OfflineDownload;
    file?: OfflineDownloadFile;
  } | null>(null);
  const [message, setMessage] = useState("");
  const clear = useMutation({
    mutationFn: async () => {
      const count = await bridge.torrents.offlineClearMissing();
      await refresh();
      return count;
    },
    onSuccess: (count) => done(`Cleared ${count} from the list.`),
  });
  // The button that was pressed has gone with its row.
  function done(text: string) {
    setDeleting(null);
    setMessage(text);
    requestAnimationFrame(() => heading.current?.focus());
  }
  const saved = downloads.data?.flatMap((download) => download.files) ?? [];
  const onDisk = saved.reduce((sum, file) => sum + file.bytesOnDisk, 0);
  const gone = saved.filter((file) => !file.bytesOnDisk).length;
  const elsewhere = downloads.data?.some(
    ({ torrent, files }) => torrent && files.some((file) => !file.bytesOnDisk),
  );
  function play(file: OfflineDownloadFile) {
    const sessionId = usePlayer.getState().sessionId;
    video.mutate(file.id, {
      onSuccess: ({ item, source, startAt }) => {
        const player = usePlayer.getState();
        if (player.sessionId === sessionId)
          player.open(item, [source], 0, startAt);
      },
    });
  }
  return (
    <section className="ui-group" aria-labelledby="offline-downloads-heading">
      <header className="ui-group-head">
        <div>
          <h2 id="offline-downloads-heading" ref={heading} tabIndex={-1}>
            Saved on this computer
          </h2>
          <p>
            These work without the internet.
            {onDisk > 0 && ` They take up ${fileSize(onDisk)}.`}
          </p>
        </div>
        <button
          type="button"
          className="cine-tool"
          aria-label="Check local files"
          title="Check local files"
          onClick={() => void downloads.refetch()}
        >
          <RefreshCw size={18} aria-hidden="true" />
        </button>
      </header>
      {downloads.isPending && (
        <div role="status" className="ui-panel ui-loading">
          <span className="sr-only">Checking local files…</span>
          <i />
          <i />
        </div>
      )}
      {downloads.isError && (
        <div role="alert" className="cine-notice">
          Vestra could not check your saved files.
          <button
            type="button"
            className="cine-link"
            onClick={() => void downloads.refetch()}
          >
            Try again
          </button>
        </div>
      )}
      {video.isError && (
        <p role="alert" className="cine-notice">
          {video.error.message}
        </p>
      )}
      <p role="status" className={message ? "cine-notice" : "sr-only"}>
        {message}
      </p>
      {gone > 0 && (
        <div className="cine-notice">
          <span>
            {gone === 1
              ? "1 saved file is not on this computer any more."
              : `${gone} saved files are not on this computer any more.`}
            {elsewhere &&
              " If they are on another drive, connect it and check again."}
          </span>
          <button
            type="button"
            className="cine-link"
            disabled={clear.isPending}
            onClick={() => clear.mutate()}
          >
            Clear {gone === 1 ? "it" : "them"} from the list
          </button>
          {clear.error && (
            <span role="alert" className="ui-error">
              {clear.error.message}
            </span>
          )}
        </div>
      )}
      {downloads.data?.length === 0 && (
        <div className="downloads-empty">
          <img src={mascot} alt="" />
          <div className="ui-empty">
            <h3>Nothing saved yet</h3>
            <p>
              Download an episode or a chapter from its page and it will be
              waiting here.
            </p>
            <div className="ui-actions">
              <Link className="btn" to="/anime">
                Browse anime
              </Link>
              <Link className="btn btn-ghost" to="/manga">
                Browse manga
              </Link>
            </div>
          </div>
        </div>
      )}
      {!!downloads.data?.length && (
        <ul className="ui-panel downloads-list">
          {downloads.data.map((download) => (
            <SavedDownload
              key={download.hash}
              download={download}
              opening={video.isPending}
              onPlay={play}
              onDelete={(file) => {
                setMessage("");
                setDeleting({ download, file });
              }}
            />
          ))}
        </ul>
      )}
      {deleting && (
        <DeleteDownload
          {...deleting}
          onClose={() => setDeleting(null)}
          onDone={done}
        />
      )}
    </section>
  );
}

function SavedDownload({
  download: { hash, title, torrent, files },
  opening,
  onPlay,
  onDelete,
}: {
  download: OfflineDownload;
  opening: boolean;
  onPlay: (file: OfflineDownloadFile) => void;
  /** Without a file, all of it. */
  onDelete: (file?: OfflineDownloadFile) => void;
}) {
  const manga = files.some((file) => file.kind === "manga");
  const mangaReady = files.some(
    (file) => file.kind === "manga" && file.available,
  );
  const missing = files.filter((file) => !file.available).length;
  const damaged = files.some((file) => !file.available && file.bytesOnDisk);
  const problem = damaged ? "changed or incomplete" : "missing";
  const only = files.length === 1 ? files[0] : undefined;
  const noun = files.every((file) => file.kind === "manga")
    ? "chapter"
    : files.every((file) => file.kind === "video")
      ? "video"
      : "file";
  const mangaHref = (chapter?: string) => {
    const query = new URLSearchParams({
      source: OFFLINE_MANGA_SOURCE,
      bookSource: OFFLINE_MANGA_SOURCE,
      book: hash,
      title: title.slice(0, 500),
      read: "1",
      resume: "1",
    });
    if (chapter) query.set("chapter", chapter);
    return `/manga?${query}`;
  };
  const action = (file: OfflineDownloadFile, className: string) =>
    !file.available ? null : file.kind === "video" ? (
      <button
        type="button"
        className={className}
        aria-label={`Play ${file.name} offline`}
        disabled={opening}
        onClick={() => onPlay(file)}
      >
        <Play aria-hidden="true" />
        Play
      </button>
    ) : (
      <Link
        className={className}
        to={mangaHref(file.id)}
        state={{ mangaParent: "downloads" }}
        aria-label={`Read ${file.name} offline`}
      >
        <BookOpen aria-hidden="true" />
        Read
      </Link>
    );
  return (
    <li className="download">
      <span className="download-kind">
        {manga ? (
          <BookOpen size={20} aria-hidden="true" />
        ) : (
          <Film size={20} aria-hidden="true" />
        )}
      </span>
      <div className="ui-copy">
        <h3>{title}</h3>
        <p className="ui-hint downloads-facts">
          <span>
            {only && shortName(only.name) !== title
              ? shortName(only.name)
              : `${files.length} ${noun}${files.length === 1 ? "" : "s"}`}
          </span>
          <span>
            {fileSize(
              files.reduce((sum, file) => sum + file.bytesOnDisk, 0) ||
                files.reduce((sum, file) => sum + file.sizeBytes, 0),
            )}
          </span>
        </p>
        {missing > 0 && (
          <p className="ui-warning">
            {missing === files.length
              ? damaged
                ? "Changed or incomplete, so it can no longer be opened."
                : "Missing. The files were moved or deleted."
              : `${missing} ${problem}.`}
          </p>
        )}
        {files.length > 1 && (
          <details className="ui-more" open={files.length <= 4}>
            <summary>
              {noun === "chapter"
                ? "Chapters"
                : noun === "video"
                  ? "Videos"
                  : "Files"}
            </summary>
            <ul className="download-files">
              {files.map((file) => (
                <li key={file.id}>
                  <span title={file.name}>{shortName(file.name)}</span>
                  <div>
                    {file.available ? (
                      action(file, "btn btn-ghost")
                    ) : (
                      <em>{file.bytesOnDisk ? "Damaged" : "Missing"}</em>
                    )}
                    {!torrent && (
                      <button
                        type="button"
                        className="cine-tool"
                        aria-label={`Delete ${shortName(file.name)}`}
                        title="Delete"
                        onClick={() => onDelete(file)}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="ui-actions">
        {mangaReady ? (
          <Link
            to={mangaHref()}
            state={{ mangaParent: "downloads" }}
            className="btn"
            aria-label={`Read or resume ${title}`}
          >
            <BookOpen aria-hidden="true" />
            Read
          </Link>
        ) : (
          only && action(only, "btn")
        )}
        <button
          type="button"
          className="cine-tool"
          aria-label={`Delete ${title}`}
          title={files.length > 1 ? "Delete all" : "Delete"}
          onClick={() => onDelete()}
        >
          <Trash2 size={19} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

/** Torrent files are named by path; the folder is noise in a list. */
export function shortName(name: string) {
  return name.split("/").at(-1) || name;
}

export function fileSize(value: number) {
  return value < 1024
    ? `${Math.round(value)} B`
    : value < 1048576
      ? `${Math.round(value / 1024)} KB`
      : value < 1073741824
        ? `${(value / 1048576).toFixed(1)} MB`
        : `${(value / 1073741824).toFixed(1)} GB`;
}
