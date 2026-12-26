import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Folder,
  FolderPlus,
  Loader2,
  RefreshCw,
  Trash2,
  Wand2,
} from "lucide-react";
import { bridge, type ScanSummary } from "@/lib/bridge";
import { keys } from "@/lib/queries";
import { SettingsBlock } from "./controls";

/**
 * Media folders.
 *
 * The only genuinely writable part of Settings, and the one that matters: with
 * no folder configured the local library can never contain anything, which
 * makes the rest of the app a metadata browser.
 */
export function MediaFolders() {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<ScanSummary | null>(null);
  const [rematched, setRematched] = useState<{
    matched: number;
    unmatched: number;
    reidentified: number;
    remapped: number;
  } | null>(null);

  const { data: folders = [] } = useQuery({
    queryKey: ["library-folders"],
    queryFn: () => bridge.library.folders(),
  });

  const folderStatus = useQuery({
    queryKey: ["library-folder-status"],
    queryFn: bridge.settings.folderStatus,
    refetchInterval: 30000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: keys.settings });
    void queryClient.invalidateQueries({ queryKey: ["library-folder-status"] });
    void queryClient.invalidateQueries({ queryKey: ["library-folders"] });
    void queryClient.invalidateQueries({ queryKey: keys.library });
    void queryClient.invalidateQueries({ queryKey: keys.libraryEntries });
    void queryClient.invalidateQueries({ queryKey: keys.diagnostics });
  };

  const pick = useMutation({
    mutationFn: () => bridge.library.pickFolder(),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => bridge.library.removeFolder(id),
    onSuccess: refresh,
  });

  const scan = useMutation({
    mutationFn: () => bridge.library.scan(),
    onSuccess: (result) => {
      setSummary(result);
      refresh();
    },
  });

  /**
   * Identify everything again from scratch.
   *
   * A scan leaves files that already carry a match alone, so a library built
   * by an earlier version keeps whatever it was given — including matches made
   * before the matcher knew that each anime season is a separate entry.
   */
  const rematch = useMutation({
    mutationFn: () => bridge.library.rematch(),
    onSuccess: (result) => {
      setRematched(result);
      refresh();
    },
  });

  const failure = pick.error ?? remove.error ?? scan.error ?? rematch.error;
  return (
    <SettingsBlock
      title="Media folders"
      keywords="library directory directories primary additional local scan re-identify"
      note="Where Vestra looks for the videos you own."
      actions={
        <>
          <button
            type="button"
            className="btn btn-ghost"
            // Not gated on folders: this re-reads the existing index rather
            // than the disk, and an index can outlive the folder it came from.
            disabled={rematch.isPending}
            onClick={() => rematch.mutate()}
            title="Look up every file again, replacing existing matches"
          >
            {rematch.isPending ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 aria-hidden="true" />
            )}
            Re-identify
          </button>
          <button
            type="button"
            className="btn"
            disabled={scan.isPending || folders.length === 0}
            onClick={() => scan.mutate()}
          >
            {scan.isPending ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            {scan.isPending ? "Scanning…" : "Scan now"}
          </button>
        </>
      }
    >
      {folders.length > 0 && (
        <ul className="settings-folders">
          {folders.map((folder, index) => {
            const missing =
              folderStatus.data?.find((v) => v.id === folder.id)?.available ===
              false;
            const name = folder.path.split(/[\\/]/).filter(Boolean).pop();
            return (
              <li key={folder.id}>
                <Folder aria-hidden="true" />
                <span className="settings-copy">
                  <span className="settings-label">
                    {name ?? folder.path}
                    {index === 0 && folders.length > 1 && (
                      <span className="settings-tag">Primary</span>
                    )}
                    {missing && (
                      <span className="settings-tag" data-tone="warning">
                        Not found, titles kept
                      </span>
                    )}
                  </span>
                  <span
                    className="settings-hint settings-path"
                    data-selectable
                    title={folder.path}
                  >
                    {folder.path}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-square"
                  aria-label={`Remove folder ${name ?? folder.path}`}
                  title="Remove folder"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(folder.id)}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {folders.length === 0 && (
        <p className="settings-hint">
          No folders yet. Add one, then scan it to build your library.
        </p>
      )}
      <div className="settings-actions">
        <button
          type="button"
          className={folders.length ? "btn" : "btn btn-primary"}
          disabled={pick.isPending}
          onClick={() => pick.mutate()}
        >
          <FolderPlus aria-hidden="true" />
          Add folder
        </button>
      </div>
      {failure && (
        <p role="alert" className="settings-error">
          {failure.message}
        </p>
      )}
      {rematched && (
        <p role="status" className="settings-hint">
          {rematched.matched} matched, {rematched.unmatched} unmatched,{" "}
          {rematched.reidentified} re-identified
          {rematched.remapped > 0
            ? `, ${rematched.remapped} kept their progress`
            : ""}
        </p>
      )}
      {summary && (
        <p role="status" className="settings-hint">
          {summary.scanned} scanned, {summary.added} added, {summary.removed}{" "}
          removed, {summary.matched} matched, {summary.unmatched} unmatched
          {summary.errors.length > 0 ? `, ${summary.errors.length} errors` : ""}
        </p>
      )}
    </SettingsBlock>
  );
}
