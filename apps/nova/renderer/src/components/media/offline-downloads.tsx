import { useMutation, useQuery } from "@tanstack/react-query";
import mascot from "../../resources/icon/mascot.png";
import { BookOpen, Play } from "lucide-react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import {
  OFFLINE_MANGA_SOURCE,
  type OfflineDownloadFile,
} from "../../../../shared/offline-downloads";

export const offlineDownloadsKey = ["offline-downloads"];

export function OfflineDownloads() {
  const downloads = useQuery({
    queryKey: offlineDownloadsKey,
    queryFn: bridge.torrents.offlineList,
    retry: false,
    staleTime: 0,
    refetchInterval: 3000,
    refetchIntervalInBackground: false,
  });
  const video = useMutation({
    mutationFn: bridge.torrents.offlineVideo,
    onError: () => void downloads.refetch(),
  });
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
    <section
      className="my-6 rounded-box border rule p-5"
      aria-labelledby="offline-downloads-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="offline-downloads-heading" className="text-lg font-semibold">
          Offline downloads
        </h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={downloads.isFetching}
          onClick={() => void downloads.refetch()}
        >
          Check local files
        </button>
      </div>
      {downloads.isPending && (
        <p className="mt-3 text-sm" role="status">
          Checking local files…
        </p>
      )}
      {downloads.isError && (
        <p className="mt-3 text-sm text-error" role="alert">
          Could not check local files. Try again.
        </p>
      )}
      {downloads.data?.length === 0 && (
        <div className="grid min-h-64 place-content-center justify-items-center gap-3 text-center">
          <img src={mascot} alt="" className="size-24 object-contain" />
          <p className="font-medium">Nothing to Show here</p>
        </div>
      )}
      {video.isError && (
        <p className="mt-3 text-sm text-error" role="alert">
          {video.error.message.replace(
            /^Error invoking remote method '[^']+': Error: /,
            "",
          )}
        </p>
      )}
      <div className="mt-2 divide-y divide-base-content/10">
        {downloads.data?.map(({ hash, title, files }) => {
          const hasManga = files.some(
            (file) => file.kind === "manga" && file.available,
          );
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
          return (
            <article key={hash} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="break-all font-medium">{title}</h3>
                {hasManga && (
                  <Link
                    to={mangaHref()}
                    state={{ mangaParent: "downloads" }}
                    className="btn btn-primary btn-sm"
                  >
                    <BookOpen className="size-4" /> Read or resume
                  </Link>
                )}
              </div>
              <ul className="mt-2 grid gap-2">
                {files.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center justify-between gap-4 text-sm"
                  >
                    <span className="min-w-0 break-all">{file.name}</span>
                    {!file.available ? (
                      <span className="shrink-0 text-base-content/65">
                        Missing or incomplete
                      </span>
                    ) : file.kind === "video" ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm shrink-0"
                        aria-label={`Play ${file.name} offline`}
                        disabled={video.isPending}
                        onClick={() => play(file)}
                      >
                        <Play className="size-4" /> Play
                      </button>
                    ) : (
                      <Link
                        className="btn btn-ghost btn-sm shrink-0"
                        to={mangaHref(file.id)}
                        state={{ mangaParent: "downloads" }}
                        aria-label={`Read ${file.name} offline`}
                      >
                        <BookOpen className="size-4" /> Read
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
    </section>
  );
}
