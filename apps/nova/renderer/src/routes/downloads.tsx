import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, Plus, RefreshCw, Search, Settings2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { Torrent } from "@vestra/types";
import {
  fileSize,
  OfflineDownloads,
  offlineDownloadsKey,
  useOfflineDownloads,
} from "@/components/media/offline-downloads";
import { TorrentSearch } from "@/components/media/torrent-search";
import { Dialog } from "@/components/ui/dialog";
import { bridge } from "@/lib/bridge";
import { useSettings } from "@/lib/queries";
import "@/styles/controls.css";
import "./downloads.css";

const STATES: Record<Torrent["state"], string> = {
  downloading: "Downloading",
  seeding: "Done, sharing with others",
  paused: "Paused",
  queued: "Waiting for its turn",
  checking: "Checking files",
  stalled: "Looking for people to download from",
  error: "Stopped by a problem in qBittorrent",
  completed: "Done",
  unknown: "Unknown",
};

export function DownloadsRoute() {
  const { data: settings } = useSettings();
  const cache = useQueryClient();
  const [dialog, setDialog] = useState<"add" | "search" | null>(null);
  const enabled = settings?.downloads.qbittorrentEnabled === true;
  const transfers = useQuery({
    queryKey: ["torrents", settings?.downloads.category],
    queryFn: bridge.torrents.list,
    enabled,
    refetchInterval: enabled
      ? (settings?.downloads.pollIntervalMs ?? 3000)
      : false,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const down = total(transfers.data, "downloadSpeed");
  const up = total(transfers.data, "uploadSpeed");
  return (
    <div className="cine-page cine-controls downloads-page">
      <header className="cine-heading">
        <h1>Downloads</h1>
        <div className="ui-actions">
          <Link className="btn btn-ghost" to="/settings?section=torrents">
            <Settings2 aria-hidden="true" />
            Connection settings
          </Link>
          {enabled && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setDialog("search")}
              >
                <Search aria-hidden="true" />
                Find torrents
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setDialog("add")}
              >
                <Plus aria-hidden="true" />
                Add transfer
              </button>
            </>
          )}
        </div>
      </header>

      <div className="downloads-body">
        {enabled && (
          <section className="ui-group" aria-labelledby="transfers-heading">
            <header className="ui-group-head">
              <div>
                <h2 id="transfers-heading">Transfers</h2>
                <p>
                  {down || up
                    ? `${fileSize(down)}/s down, ${fileSize(up)}/s up`
                    : `From qBittorrent, in the ${settings.downloads.category} category`}
                </p>
              </div>
              <button
                type="button"
                className="cine-tool"
                aria-label="Refresh transfers"
                title="Refresh transfers"
                onClick={() => void transfers.refetch()}
              >
                <RefreshCw size={18} aria-hidden="true" />
              </button>
            </header>
            {transfers.isPending && (
              <div role="status" className="ui-panel ui-loading">
                <span className="sr-only">Connecting to qBittorrent…</span>
                <i />
                <i />
              </div>
            )}
            {transfers.error && (
              <div role="alert" className="cine-notice">
                Vestra could not reach qBittorrent. Make sure it is open, then
                try again.
                <button
                  type="button"
                  className="cine-link"
                  onClick={() => void transfers.refetch()}
                >
                  Try again
                </button>
              </div>
            )}
            {!transfers.error && transfers.data?.length === 0 && (
              <p className="downloads-none">
                Nothing is transferring. Find a torrent, or add a magnet link.
              </p>
            )}
            {!!transfers.data?.length && (
              <ul className="ui-panel downloads-list">
                {transfers.data.map((torrent) => (
                  <Transfer key={torrent.hash} torrent={torrent} />
                ))}
              </ul>
            )}
          </section>
        )}

        <OfflineDownloads />

        {settings && !enabled && (
          <section className="ui-panel downloads-connect">
            <div className="ui-copy">
              <h2 className="ui-label">Download torrents too</h2>
              <p className="ui-hint">
                Connect qBittorrent to add magnet links and follow transfers
                here.
              </p>
            </div>
            <Link className="btn" to="/settings?section=torrents">
              Connect qBittorrent
            </Link>
          </section>
        )}
      </div>

      {dialog === "add" && (
        <AddTransfer
          onClose={() => setDialog(null)}
          onAdded={() => {
            setDialog(null);
            void cache.invalidateQueries({ queryKey: ["torrents"] });
          }}
        />
      )}
      {dialog === "search" && <TorrentSearch onClose={() => setDialog(null)} />}
    </div>
  );
}

function Transfer({ torrent }: { torrent: Torrent }) {
  const cache = useQueryClient();
  const offline = useOfflineDownloads();
  const paused = torrent.state === "paused";
  const done = torrent.progress === 1;
  const saved = offline.data?.some(
    (entry) => entry.hash === torrent.hash.toLowerCase(),
  );
  const toggle = useMutation({
    mutationFn: () =>
      paused
        ? bridge.torrents.resume(torrent.hash)
        : bridge.torrents.pause(torrent.hash),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["torrents"] }),
  });
  const verify = useMutation({
    mutationFn: () => bridge.torrents.verifyOffline(torrent.hash),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: offlineDownloadsKey });
      void cache.invalidateQueries({ queryKey: ["manga", "sources"] });
    },
  });
  const failure = toggle.error ?? verify.error;
  const left = torrent.state === "downloading" && timeLeft(torrent.etaSeconds);
  return (
    <li className="download">
      <div className="ui-copy">
        <h3>{torrent.name}</h3>
        <p
          className={
            torrent.state === "error"
              ? "ui-warning downloads-facts"
              : "ui-hint downloads-facts"
          }
        >
          <span>{STATES[torrent.state] ?? torrent.state}</span>
          <span>
            {done
              ? fileSize(torrent.sizeBytes)
              : `${fileSize(torrent.downloadedBytes)} of ${fileSize(torrent.sizeBytes)}`}
          </span>
          {torrent.downloadSpeed > 0 && (
            <span>{fileSize(torrent.downloadSpeed)}/s</span>
          )}
          {left && <span>{left}</span>}
        </p>
        {!done && (
          <div className="download-progress">
            <progress
              className="cine-progress"
              aria-label={`${torrent.name} download progress`}
              value={torrent.progress}
              max={1}
            />
            <span>{Math.floor(torrent.progress * 100)}%</span>
          </div>
        )}
        {verify.data && (
          <p role="status" className="ui-success">
            {verify.data.available === 1
              ? "1 file is ready offline."
              : `${verify.data.available} files are ready offline.`}
            {verify.data.unavailable > 0 &&
              ` ${verify.data.unavailable} could not be checked.`}
          </p>
        )}
        {failure && (
          <p role="alert" className="ui-error">
            {failure.message}
          </p>
        )}
      </div>
      <div className="ui-actions">
        {done && torrent.state !== "checking" && torrent.state !== "error" && (
          <button
            type="button"
            className="btn"
            disabled={verify.isPending}
            onClick={() => verify.mutate()}
          >
            {verify.isPending
              ? "Checking files…"
              : saved
                ? "Check files again"
                : "Make available offline"}
          </button>
        )}
        <button
          type="button"
          className="cine-tool"
          aria-label={`${paused ? "Resume" : "Pause"} ${torrent.name}`}
          title={paused ? "Resume" : "Pause"}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
        >
          {paused ? (
            <Play size={19} aria-hidden="true" />
          ) : (
            <Pause size={19} aria-hidden="true" />
          )}
        </button>
      </div>
    </li>
  );
}

function AddTransfer({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => void;
}) {
  const [urls, setUrls] = useState("");
  const add = useMutation({
    mutationFn: bridge.torrents.add,
    onSuccess: onAdded,
  });
  return (
    <Dialog
      title="Add transfer"
      subtitle="Only download what you have the right to."
      busy={add.isPending}
      onClose={onClose}
      onSubmit={() =>
        add.mutate(
          urls
            .split(/\r?\n/)
            .map((value) => value.trim())
            .filter(Boolean),
        )
      }
      footer={
        <>
          {add.error && (
            <p role="alert" className="ui-error">
              {add.error.message}
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={add.isPending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary"
            disabled={add.isPending || !urls.trim()}
          >
            {add.isPending ? "Adding…" : "Add to qBittorrent"}
          </button>
        </>
      }
    >
      <div className="ui-form">
        <label>
          Magnet links or torrent addresses
          <textarea
            className="textarea"
            required
            rows={5}
            value={urls}
            onChange={(event) => setUrls(event.target.value)}
            placeholder="magnet:?xt=…"
          />
          <span className="ui-hint">One per line.</span>
        </label>
      </div>
    </Dialog>
  );
}

function total(
  transfers: Torrent[] | undefined,
  key: "downloadSpeed" | "uploadSpeed",
) {
  return (transfers ?? []).reduce((sum, entry) => sum + entry[key], 0);
}

function timeLeft(seconds: number | null | undefined) {
  if (!seconds) return null;
  if (seconds < 60) return "less than a minute left";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  return hours < 48
    ? `${hours} hr ${minutes % 60} min left`
    : `${Math.round(hours / 24)} days left`;
}
