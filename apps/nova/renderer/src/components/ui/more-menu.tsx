import { Ellipsis } from "lucide-react";
import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

/**
 * A button that opens a small panel of actions.
 *
 * It uses a native popover, so the panel is never clipped by a scrolling row,
 * Escape and outside clicks close it, and focus returns to the button. The
 * contents mount only while open: a shelf can hold dozens of these.
 *
 * Give an action `data-close` when choosing it should close the panel.
 */
export function MoreMenu({
  label,
  className = "cine-round",
  panelClassName = "",
  icon,
  onOpenChange,
  children,
}: {
  label: string;
  className?: string;
  panelClassName?: string;
  icon?: ReactNode;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  const anchor = `--menu-${id.replace(/[^a-z0-9]/gi, "")}`;
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-expanded={open}
        popoverTarget={id}
        style={{ anchorName: anchor } as CSSProperties}
      >
        {icon ?? <Ellipsis size={20} aria-hidden="true" />}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        className={`cine-menu ${panelClassName}`}
        style={{ positionAnchor: anchor } as CSSProperties}
        onBeforeToggle={(event) => {
          const next = event.newState === "open";
          setOpen(next);
          onOpenChange?.(next);
        }}
        onClick={(event) => {
          if ((event.target as Element).closest("[data-close]"))
            panel.current?.hidePopover();
        }}
      >
        {open && children}
      </div>
    </>
  );
}
