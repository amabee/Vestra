import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import "@/styles/controls.css";

/**
 * A modal with a fixed title and buttons around a scrolling middle.
 *
 * Mount it to open it. It is a native dialog, so the page behind cannot be
 * reached and Escape cancels, except while `busy`. Focus goes back to whatever
 * opened it.
 */
export function Dialog({
  title,
  art,
  subtitle,
  busy = false,
  wide,
  closeLabel,
  onClose,
  onSubmit,
  footer,
  children,
}: {
  title: string;
  art?: ReactNode;
  subtitle?: ReactNode;
  busy?: boolean;
  wide?: boolean;
  /** Adds a close button and lets a click outside close it. For viewing only:
   * a dialog holding unsaved choices should not vanish on a stray click. */
  closeLabel?: string;
  onClose: () => void;
  /** Makes the dialog one form, so Enter works from any field. */
  onSubmit?: (event: FormEvent) => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current?.showModal();
    // React's autoFocus runs before the dialog is open, when nothing in it can
    // take focus.
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  // Close first: until then the page behind is inert and cannot take focus.
  const dismiss = () => {
    dialog.current?.close();
    onClose();
  };
  const inside = (
    <>
      <header className="ui-dialog-head">
        {art}
        <div className="ui-copy">
          <h2>{title}</h2>
          {subtitle && <p className="ui-hint">{subtitle}</p>}
        </div>
        {closeLabel && (
          <button
            type="button"
            className="cine-tool"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={dismiss}
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </header>
      <div className="ui-dialog-body">{children}</div>
      {footer && <footer className="ui-dialog-foot">{footer}</footer>}
    </>
  );
  return (
    <dialog
      ref={dialog}
      className="ui-dialog cine-controls"
      data-wide={wide || undefined}
      aria-label={title}
      onClick={(event) => {
        if (!closeLabel || event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom
        )
          dismiss();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) dismiss();
      }}
    >
      {onSubmit ? (
        <form
          style={{ display: "contents" }}
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(event);
          }}
        >
          {inside}
        </form>
      ) : (
        inside
      )}
    </dialog>
  );
}
