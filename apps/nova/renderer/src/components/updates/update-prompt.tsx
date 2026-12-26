import { useEffect, useId, useRef, useState } from "react";
import { ArrowDownToLine, RotateCw, X } from "lucide-react";
import { bridge } from "@/lib/bridge";
import { usePlayer } from "@/lib/player-store";
import christmasTraveler from "@/resources/startup/christmas-traveler.webp";
import mascot from "@/resources/startup/mascot.webp";
import moonlitCharacter from "@/resources/startup/moonlit-character.webp";
import { isChristmasSeason } from "@/lib/christmas-season";
import { timeLeft } from "@/lib/time-left";
import { ReleaseNotes } from "./release-notes";
import { flareStar, moveStar, playOpening } from "./update-motion";
import {
  updatePromptEvent,
  useAppUpdates,
  useUpdateCommand,
} from "./use-app-updates";
import "./update-prompt.css";

const seenVersionKey = "vestra.whats-new.seen-version";
const pendingNotesKey = "vestra.whats-new.pending-notes";
/** Long enough to notice that a button has just become "Restart and install". */
const NEW_BUTTON_MS = 800;

/** 1.1.0 is spoken of as 1.1, and 1.1.2 keeps its last number. */
const shortVersion = (version: string) => version.replace(/\.0$/, "");
const megabytes = (bytes: number) => Math.round(bytes / 1048576);

/** An announcement, never an automatic download or restart. */
export function UpdatePrompt() {
  const { data: state } = useAppUpdates();
  const command = useUpdateCommand();
  const playing = usePlayer((player) => player.item !== null);
  const [open, setOpen] = useState<"available" | "installed" | null>(null);
  const [installedNotes, setInstalledNotes] = useState<string | null>(null);
  const seen = useRef(new Set<string>());
  const dialog = useRef<HTMLDialogElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const christmas = isChristmasSeason();
  const titleId = useId();
  const descriptionId = useId();
  const version = state?.version;
  const phase = state?.phase;
  const currentVersion = state?.currentVersion;
  const installedUpdatesEnabled =
    Boolean(currentVersion) && phase !== "disabled";
  const installed = open === "installed";
  const dialogVersion = installed ? currentVersion : version;
  const shown = open !== null && Boolean(dialogVersion);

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
    if (!shown || !element) return;
    const previousFocus = document.activeElement;
    element.showModal();
    const stopMotion = playOpening(element, christmas);
    return () => {
      stopMotion();
      element.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, [shown, christmas]);

  const arrived = phase === "downloaded" || phase === "installing";
  const percent = arrived ? 100 : (state?.progress?.percent ?? 0);
  useEffect(() => {
    if (open === "available" && line.current) moveStar(line.current, percent);
  }, [open, percent]);

  const readyAt = useRef(0);
  const lastPhase = useRef(phase);
  useEffect(() => {
    const finished =
      lastPhase.current === "downloading" && phase === "downloaded";
    lastPhase.current = phase;
    // Without a line on screen there is no window, so no button has changed.
    if (!finished || !line.current) return;
    readyAt.current = Date.now();
    flareStar(line.current);
  }, [phase]);

  if (!open || !state || !dialogVersion) return null;
  const ready = phase === "downloaded";
  const downloading = phase === "downloading";
  const installing = phase === "installing";
  const failed = phase === "error" || Boolean(command.error);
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
  const name = `Vestra ${shortVersion(dialogVersion)}`;
  const title = installed ? "What’s new" : name;
  const notes = installed ? installedNotes : state.releaseNotes;
  const { progress } = state;
  const left =
    progress && progress.bytesPerSecond > 0
      ? timeLeft(
          (progress.total - progress.transferred) / progress.bytesPerSecond,
        )
      : null;
  const act = () => {
    if (installed || downloading) return dismiss();
    if (ready && Date.now() - readyAt.current < NEW_BUTTON_MS) return;
    command.mutate(ready ? "install" : "download");
  };
  return (
    <dialog
      ref={dialog}
      className="nova-update-dialog"
      data-christmas={christmas || undefined}
      data-long-title={installed || title.length > 10 || undefined}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <div className="nova-update-card">
        <header className="nova-update-hero">
          <div className="nova-update-art" aria-hidden="true">
            <div className="nova-update-scenery">
              <div />
            </div>
            <div className="nova-update-light" />
            <div className="nova-update-dim" />
            <div className="nova-update-companion">
              <img
                src={christmas ? christmasTraveler : moonlitCharacter}
                alt=""
              />
            </div>
            <div className="nova-update-shade" />
            <div className="nova-update-drift" />
            <img className="nova-update-mascot" src={mascot} alt="" />
          </div>
          <div className="nova-update-words">
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId} role="status">
              {installed
                ? `You are now on ${name}.`
                : installing
                  ? "Restarting to install…"
                  : ready
                    ? "Ready to install."
                    : downloading
                      ? "Downloading. You can keep browsing."
                      : phase === "error"
                        ? "The update needs another try."
                        : `A new version is available. You have ${shortVersion(state.currentVersion)}.`}
            </p>
          </div>
          <button
            type="button"
            className="nova-update-close"
            onClick={dismiss}
            aria-label={
              installed ? "Close What’s new" : "Close update announcement"
            }
          >
            <X aria-hidden="true" />
          </button>
        </header>
        <div
          ref={line}
          className="nova-update-line"
          data-moving={(!installed && (downloading || arrived)) || undefined}
          aria-hidden="true"
        >
          <div className="nova-update-fill" />
          <div className="nova-update-runner">
            <div className="nova-update-star">
              <svg viewBox="-20 -20 40 40">
                <path d="M0-19 3.6-3.6 19 0 3.6 3.6 0 19-3.6 3.6-19 0-3.6-3.6Z" />
              </svg>
            </div>
          </div>
        </div>
        <section
          className="nova-update-notes"
          aria-label="What’s new in this update"
        >
          {notes ? (
            <ReleaseNotes notes={notes} inWindow />
          ) : (
            <p>
              Release notes could not be loaded.{" "}
              <button
                type="button"
                className="link"
                onClick={() => {
                  void bridge.shell
                    .openExternal(
                      `https://github.com/amabee/Vestra/releases/tag/v${dialogVersion}`,
                    )
                    .catch(() => undefined);
                }}
              >
                View them on GitHub
              </button>
            </p>
          )}
        </section>
        <footer className="nova-update-foot">
          {downloading ? (
            <div className="nova-update-hint">
              <progress
                className="sr-only"
                aria-label="Update download progress"
                max={100}
                value={percent}
              />
              <strong>
                {[`${Math.round(percent)}%`, left].filter(Boolean).join(", ")}
              </strong>
              {progress && (
                <span>
                  {megabytes(progress.transferred)} of{" "}
                  {megabytes(progress.total)} MB
                </span>
              )}
            </div>
          ) : failed && !installed ? (
            <p role="alert" className="nova-update-hint nova-update-error">
              {state.message ??
                "The update controls couldn’t be reached. Please try again."}
            </p>
          ) : (
            <p className="nova-update-hint">
              {installed
                ? null
                : ready || installing
                  ? "Restarting closes anything you are watching or reading."
                  : "Download now, restart when it suits you."}
            </p>
          )}
          {!installed && !downloading && (
            <button
              type="button"
              className="nova-update-button"
              onClick={dismiss}
            >
              Later
            </button>
          )}
          {/* One button throughout, so the keyboard keeps its place. */}
          <button
            type="button"
            className="nova-update-button nova-update-main"
            disabled={command.isPending || installing}
            onClick={act}
          >
            {installed || downloading ? null : ready || installing ? (
              <RotateCw aria-hidden="true" />
            ) : (
              <ArrowDownToLine aria-hidden="true" />
            )}
            {installed
              ? "Done"
              : installing
                ? "Restarting…"
                : downloading
                  ? "Keep browsing"
                  : ready
                    ? "Restart and install"
                    : phase === "error"
                      ? "Retry download"
                      : "Download update"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
