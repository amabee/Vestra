import { ArrowDownToLine, RefreshCw, RotateCw } from "lucide-react";
import { bridge } from "@/lib/bridge";
import { SettingsBlock } from "@/components/settings/controls";
import { ReleaseNotes } from "./release-notes";
import {
  useAppUpdates,
  useUpdateCommand,
  showUpdatePrompt,
} from "./use-app-updates";

export function UpdateIndicator() {
  const { data } = useAppUpdates();
  if (!data || !["available", "downloaded"].includes(data.phase)) return null;
  return (
    <button
      onClick={showUpdatePrompt}
      aria-haspopup="dialog"
      aria-label="Open app update details"
      className="meta text-primary hover:underline"
      aria-live="polite"
    >
      {data.phase === "downloaded"
        ? "Update ready to install"
        : "Update available"}{" "}
      · {data.version}
    </button>
  );
}
export function AppUpdatesPanel() {
  const query = useAppUpdates();
  const state = query.data;
  const command = useUpdateCommand();
  const busy =
    command.isPending ||
    (!!state &&
      ["checking", "downloading", "installing"].includes(state.phase));
  const label = !state
    ? "Reading update status…"
    : {
        disabled: "Updates unavailable for this run",
        idle: "Ready to check",
        checking: "Checking for updates…",
        current: "You’re up to date",
        available: `Version ${state.version} is available`,
        downloading: `Downloading ${state.version}…`,
        downloaded: `Version ${state.version} is ready`,
        installing: "Restarting to install…",
        error: "Update needs attention",
      }[state.phase];
  return (
    <SettingsBlock
      id="app-updates"
      title="App updates"
      keywords="download install release version"
      note="Vestra checks for new versions by itself. You choose when to download and restart."
    >
      <div className="settings-version">
        <div className="settings-copy">
          <p className="settings-version-name">
            Vestra Nova{" "}
            {state?.currentVersion && <span>{state.currentVersion}</span>}
          </p>
          <p role="status">{label}</p>
          {state?.lastCheckedAt && (
            <p className="settings-hint">
              Last checked {new Date(state.lastCheckedAt).toLocaleString()}
            </p>
          )}
        </div>
        <div className="settings-actions">
          <button
            type="button"
            className="btn"
            disabled={
              !state ||
              state.phase === "disabled" ||
              busy ||
              state.phase === "downloaded"
            }
            onClick={() => command.mutate("check")}
          >
            <RefreshCw
              className={state?.phase === "checking" ? "animate-spin" : ""}
              aria-hidden="true"
            />
            Check for updates
          </button>
          {(state?.phase === "available" ||
            (state?.phase === "error" && state.version)) && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => command.mutate("download")}
            >
              <ArrowDownToLine aria-hidden="true" />
              {state.phase === "error" ? "Retry download" : "Download update"}
            </button>
          )}
          {state?.phase === "downloaded" && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => command.mutate("install")}
            >
              <RotateCw aria-hidden="true" />
              Restart and install
            </button>
          )}
        </div>
      </div>
      {state?.progress && (
        <div className="settings-progress">
          <progress
            max={100}
            value={state.progress.percent}
            aria-label="Update download progress"
          />
          <p className="settings-hint">
            {Math.round(state.progress.percent)}%,{" "}
            {(state.progress.transferred / 1048576).toFixed(1)} of{" "}
            {(state.progress.total / 1048576).toFixed(1)} MB at{" "}
            {(state.progress.bytesPerSecond / 1048576).toFixed(1)} MB/s
          </p>
        </div>
      )}
      {state?.message && (
        <p
          className={
            state.phase === "error" ? "settings-error" : "settings-hint"
          }
          role={state.phase === "error" ? "alert" : undefined}
        >
          {state.message}
        </p>
      )}
      {(query.error || command.error) && (
        <p role="alert" className="settings-error">
          Update controls could not be reached. Restart the app and try again.
        </p>
      )}
      {state?.phase === "downloaded" && (
        <p className="settings-hint">
          Restart when you’re ready. Playback and open readers will close.
        </p>
      )}
      {state?.releaseNotes && (
        <details className="settings-more">
          <summary>What’s new</summary>
          <ReleaseNotes notes={state.releaseNotes} />
        </details>
      )}
      <button
        type="button"
        className="settings-link"
        onClick={() =>
          void bridge.shell.openExternal(
            "https://github.com/amabee/Vestra/releases",
          )
        }
      >
        View all releases
      </button>
    </SettingsBlock>
  );
}
