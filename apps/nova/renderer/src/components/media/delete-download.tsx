import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "@/components/ui/dialog";
import { bridge } from "@/lib/bridge";
import { keys } from "@/lib/queries";
import type {
  OfflineDownload,
  OfflineDownloadFile,
} from "../../../../shared/offline-downloads";
import { fileSize, offlineDownloadsKey, shortName } from "./offline-downloads";

/** Everything that may show a saved file: lists, readers and Continue rows. */
export function useRefreshSaved() {
  const cache = useQueryClient();
  return () => {
    void cache.invalidateQueries({ queryKey: ["manga"] });
    void cache.invalidateQueries({ queryKey: ["torrents"] });
    void cache.invalidateQueries({ queryKey: keys.progress });
    return cache.invalidateQueries({ queryKey: offlineDownloadsKey });
  };
}

/** Confirms deleting a saved download, or one chapter of it. */
export function DeleteDownload({
  download,
  file,
  onClose,
  onDone,
}: {
  download: OfflineDownload;
  file?: OfflineDownloadFile;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const refresh = useRefreshSaved();
  const files = file ? [file] : download.files;
  const name = file ? shortName(file.name) : download.title;
  const bytes = files.reduce((sum, entry) => sum + entry.bytesOnDisk, 0);
  const remove = useMutation({
    mutationFn: async (keepFiles: boolean) => {
      const result = await bridge.torrents.offlineRemove({
        hash: download.hash,
        files: file && [file.id],
        keepFiles,
      });
      await refresh();
      return result;
    },
    onSuccess: ({ freedBytes, failed }, keepFiles) => {
      if (failed.length) return;
      onDone(
        keepFiles
          ? `${name} is off the list.`
          : `Deleted ${name}. ${fileSize(freedBytes)} freed.`,
      );
    },
  });
  const failed = remove.data?.failed ?? [];
  const busy = remove.isPending;
  return (
    <Dialog
      title={bytes ? `Delete ${name}?` : `Remove ${name} from the list?`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {remove.error && (
            <p role="alert" className="ui-error">
              {remove.error.message}
            </p>
          )}
          {failed.length > 0 && (
            <p role="alert" className="ui-error">
              {failed.length === 1
                ? `${shortName(failed[0]!.name)} could not be deleted.`
                : `${failed.length} files could not be deleted.`}{" "}
              {failed[0]!.reason}
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            data-autofocus
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          {download.torrent && bytes > 0 && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => remove.mutate(true)}
            >
              Keep files, remove from list
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => remove.mutate(!bytes)}
          >
            {!bytes
              ? "Remove from list"
              : busy && !remove.variables
                ? "Deleting…"
                : failed.length || remove.error
                  ? "Try again"
                  : "Delete"}
          </button>
        </>
      }
    >
      <div className="download-delete">
        {bytes ? (
          <>
            <p>
              This frees <strong>{fileSize(bytes)}</strong>
              {files.length > 1 && ` from ${files.length} files`} and cannot be
              undone.
            </p>
            {download.torrent && (
              <p className="ui-hint">
                The torrent goes from qBittorrent too, with any other files that
                came with it.
              </p>
            )}
          </>
        ) : (
          <p>
            {files.length === 1 ? "Its file is" : "Its files are"} not on this
            computer any more, so nothing will be deleted.
            {download.torrent &&
              " If you saved it to another drive, connect that drive instead."}
          </p>
        )}
      </div>
    </Dialog>
  );
}
