import { bridge } from "@/lib/bridge";

/** Minimise, maximise and close, for whatever is drawn as the title bar. */
export function WindowControls() {
  return (
    <div className="cine-window no-drag">
      <button
        type="button"
        aria-label="Minimise"
        title="Minimise"
        onClick={() => void bridge.window.minimize()}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5h10" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Maximise or restore"
        title="Maximise or restore"
        onClick={() => void bridge.window.toggleMaximize()}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M.5.5h9v9h-9z" />
        </svg>
      </button>
      <button
        type="button"
        className="cine-window-close"
        aria-label="Close"
        title="Close"
        onClick={() => void bridge.window.close()}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="m0 0 10 10M10 0 0 10" />
        </svg>
      </button>
    </div>
  );
}
