import { ChevronLeft, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import "./player.css";

/** The small panel that player menus open in, over the picture. */
export function PlayerPanel({
  label,
  title,
  page,
  onBack,
  onClose,
  children,
}: {
  label: string;
  title?: string;
  /** Changes when the contents are swapped, so focus can follow. */
  page?: string;
  onBack?: () => void;
  onClose?: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);

  // The row that was clicked is gone once a page changes, and focus with it.
  useEffect(() => {
    if (page) panel.current?.focus({ preventScroll: true });
  }, [page]);

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label={label}
      data-player-panel
      className="player-panel"
      onDoubleClick={(event) => event.stopPropagation()}
      // Space presses the focused button here instead of pausing the video.
      onKeyDown={(event) => {
        if (event.key === " " && event.target instanceof HTMLButtonElement)
          event.stopPropagation();
      }}
    >
      {onBack ? (
        <button type="button" className="player-panel-back" onClick={onBack}>
          <ChevronLeft aria-hidden="true" />
          {title}
        </button>
      ) : title ? (
        <header>
          <h2>{title}</h2>
          {onClose ? (
            <button
              type="button"
              className="player-icon"
              aria-label="Done"
              title="Done"
              onClick={onClose}
            >
              <X aria-hidden="true" />
            </button>
          ) : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}
