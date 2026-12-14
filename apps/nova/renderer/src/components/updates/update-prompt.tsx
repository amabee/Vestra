import { useEffect, useId, useRef, useState } from "react";
import { ArrowDownToLine, Check, RotateCw, X } from "lucide-react";
import { bridge } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import wordmark from "@/resources/startup/vestra-wordmark.webp";
import christmasTrim from "@/resources/startup/christmas-trim.svg";
import { isChristmasSeason } from "@/lib/christmas-season";
import { playEntrance } from "@/lib/entrance-motion";
import { ReleaseNotes } from "./release-notes";
import {
  updatePromptEvent,
  useAppUpdates,
  useUpdateCommand,
} from "./use-app-updates";
import "./update-prompt.css";

const seenVersionKey = "vestra.whats-new.seen-version";
const pendingNotesKey = "vestra.whats-new.pending-notes";

/** An announcement, never an automatic download or restart. */
export function UpdatePrompt() {
  const { data: state } = useAppUpdates();
  const command = useUpdateCommand();
  const playing = usePlayer((player) => player.item !== null);
  const [open, setOpen] = useState<"available" | "installed" | null>(null);
  const [installedNotes, setInstalledNotes] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const version = state?.version;
  const phase = state?.phase;
  const currentVersion = state?.currentVersion;
  const installedUpdatesEnabled =
    Boolean(currentVersion) && phase !== "disabled";
  const installed = open === "installed";
  const dialogVersion = installed ? currentVersion : version;

  useEffect(() => {
    if (!currentVersion || !installedUpdatesEnabled) return;
    let active = true;
    const load = async () => {
      try {
        if (localStorage.getItem(seenVersionKey) === currentVersion) return;
        const cached = localStorage.getItem(pendingNotesKey);
        const prefix = `${currentVersion}\n`;
        if (cached?.startsWith(prefix)) {
          setInstalledNotes(cached.slice(prefix.length));
          return;
        }
      } catch {
        // A session without storage can still show published notes.
      }
      const notes = await bridge.updates.installedNotes().catch(() => "");
      if (active) setInstalledNotes(notes);
    };
    void load();
    return () => {
      active = false;
    };
  }, [currentVersion, installedUpdatesEnabled]);

  useEffect(() => {
    if (!version || !state?.releaseNotes || phase !== "downloaded") return;
    try {
      localStorage.setItem(
        pendingNotesKey,
        `${version}\n${state.releaseNotes}`,
      );
    } catch {
      // The installed app can fetch notes if the cache is unavailable.
    }
  }, [version, phase, state?.releaseNotes]);

  useEffect(() => {
    const showInstalled = installedNotes !== null && Boolean(currentVersion);
    if (
      !showInstalled &&
      (!version || (phase !== "available" && phase !== "downloaded"))
    )
      return;
    const token = showInstalled
      ? `installed:${currentVersion}`
      : `${version}:${phase}`;
    if (seen.current.has(token)) return;
    let timer: number | undefined;
    const announce = () => {
      if (playing || document.visibilityState === "hidden") return;
      const otherDialog = document.querySelector("dialog[open]");
      if (otherDialog && otherDialog !== dialog.current) return;
      if (open && (showInstalled || open === "installed")) return;
      if (seen.current.has(token)) return;
      seen.current.add(token);
      setOpen(showInstalled ? "installed" : "available");
      window.clearInterval(timer);
    };
    announce();
    if (seen.current.has(token)) return;
    timer = window.setInterval(announce, 1000);
    document.addEventListener("visibilitychange", announce);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", announce);
    };
  }, [version, phase, playing, installedNotes, currentVersion, open]);

  useEffect(() => {
    const show = () => {
      if (open === "installed") return;
      if (
        !version ||
        !["available", "downloading", "downloaded", "error"].includes(
          phase ?? "",
        )
      )
        return;
      seen.current.add(`${version}:${phase}`);
      setOpen("available");
    };
    window.addEventListener(updatePromptEvent, show);
    return () => window.removeEventListener(updatePromptEvent, show);
  }, [version, phase, open]);

  useEffect(() => {
    const element = dialog.current;
    if (!open || !dialogVersion || !element) return;
    const previousFocus = document.activeElement;
    element.showModal();
    const stopEntrance = playEntrance(element, (timeline) => {
      timeline.fromTo(
        ".nova-update-card",
        { opacity: 0.65, y: 7 },
        { opacity: 1, y: 0, duration: 0.24, clearProps: "opacity,transform" },
      );
    });
    return () => {
      stopEntrance();
      element.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, [open, dialogVersion]);

  if (!open || !state || !dialogVersion) return null;
  const ready = phase === "downloaded";
  const downloading = phase === "downloading";
  const installing = phase === "installing";
  const busy = command.isPending || downloading || installing;
  const christmas = isChristmasSeason();
  const dismiss = () => {
    if (installed) {
      try {
        localStorage.setItem(seenVersionKey, dialogVersion);
        if (
          localStorage
            .getItem(pendingNotesKey)
            ?.startsWith(`${dialogVersion}\n`)
        )
          localStorage.removeItem(pendingNotesKey);
      } catch {
        // Dismiss the dialog even if this session cannot persist it.
      }
      setInstalledNotes(null);
    }
    setOpen(null);
  };
  return (
    <dialog
      ref={dialog}
      className="nova-update-dialog"
      aria-labelledby={titleId}
      aria-describedby={installed ? undefined : descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className="nova-update-card">
        <header className="nova-update-bar">
          <span className="nova-update-brand">
            <img src={wordmark} alt="" />
            Vestra Nova
          </span>
          <button
            className="nova-update-close btn btn-sm btn-circle btn-ghost"
            onClick={dismiss}
            aria-label={
              installed ? "Close What’s new" : "Close update announcement"
            }
          >
            <X className="size-4" />
          </button>
        </header>
        <div
          className="nova-update-hero"
          data-christmas={christmas || undefined}
        >
          {christmas && (
            <img className="nova-update-trim" src={christmasTrim} alt="" />
          )}
          <div>
            <span className="nova-update-eyebrow">
              {installed ? "Update installed" : "Software update"}
            </span>
            <h2 id={titleId}>
              {installed
                ? "What’s new"
                : installing
                  ? "Installing update"
                  : ready
                    ? "Update ready to install"
                    : "Update available"}
            </h2>
            <div className="nova-update-version">
              {!installed && (
                <>
                  <span>v{state.currentVersion}</span>
                  <span aria-hidden="true">→</span>
                </>
              )}
              <strong>v{dialogVersion}</strong>
              {ready && !installed && (
                <Check className="size-3.5" aria-label="Downloaded" />
              )}
            </div>
          </div>
        </div>
        <section
          className="nova-update-notes"
          aria-label="What’s new in this update"
        >
          {!installed && <h3>What’s new</h3>}
          {(installed ? installedNotes : state.releaseNotes) ? (
            <ReleaseNotes
              notes={(installed ? installedNotes : state.releaseNotes) ?? ""}
              omitTitle
            />
          ) : installed ? (
            <p>
              <button
                className="link"
                onClick={() => {
                  void bridge.shell
                    .openExternal(
                      `https://github.com/amabee/Vestra/releases/tag/v${dialogVersion}`,
                    )
                    .catch(() => undefined);
                }}
              >
                View release notes on GitHub
              </button>
            </p>
          ) : (
            <p>
              Fresh improvements are on their way. Release details will appear
              here when available.
            </p>
          )}
        </section>
        {installed ? (
          <div className="nova-update-bottom nova-update-actions">
            <button className="btn btn-primary" onClick={dismiss}>
              Done
            </button>
          </div>
        ) : (
          <div className="nova-update-bottom">
            {downloading && (
              <div className="nova-update-download" role="status">
                <div>
                  <span>Bringing the good stuff…</span>
                  <strong>{Math.round(state.progress?.percent ?? 0)}%</strong>
                </div>
                <progress
                  className="progress progress-primary w-full"
                  aria-label="Update download progress"
                  max={100}
                  value={state.progress?.percent ?? 0}
                />
                {state.progress && (
                  <p>
                    {(state.progress.transferred / 1048576).toFixed(1)} /{" "}
                    {(state.progress.total / 1048576).toFixed(1)} MB ·{" "}
                    {(state.progress.bytesPerSecond / 1048576).toFixed(1)} MB/s
                  </p>
                )}
              </div>
            )}
            {(phase === "error" || command.error) && (
              <p role="alert" className="nova-update-error">
                {state.message ??
                  "The update controls couldn’t be reached. Please try again."}
              </p>
            )}
            <p id={descriptionId} className="nova-update-hint" role="status">
              {installing
                ? "Restarting to install…"
                : ready
                  ? "Restarting will close playback and open readers."
                  : downloading
                    ? "Keep browsing. We’ll let you know when it’s ready."
                    : "Download now, restart when it suits you."}
            </p>
            <div className="nova-update-actions">
              <button className="btn btn-ghost" onClick={dismiss}>
                {downloading ? "Keep browsing" : "Later"}
              </button>
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={() => command.mutate(ready ? "install" : "download")}
              >
                {ready || installing ? (
                  <RotateCw className="size-4" />
                ) : (
                  <ArrowDownToLine className="size-4" />
                )}
                {installing
                  ? "Restarting…"
                  : downloading
                    ? "Downloading…"
                    : ready
                      ? "Restart and install"
                      : phase === "error"
                        ? "Retry download"
                        : "Download update"}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
