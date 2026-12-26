import { useEffect, useRef, type FormEvent, type ReactNode } from "react";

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
  onClose,
  onSubmit,
  footer,
  children,
}: {
  title: string;
  art?: ReactNode;
  subtitle?: ReactNode;
  busy?: boolean;
  onClose: () => void;
  /** Makes the dialog one form, so Enter works from any field. */
  onSubmit?: (event: FormEvent) => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    dialog.current?.showModal();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  const inside = (
    <>
      <header className="ui-dialog-head">
        {art}
        <div className="ui-copy">
          <h2>{title}</h2>
          {subtitle && <p className="ui-hint">{subtitle}</p>}
        </div>
      </header>
      <div className="ui-dialog-body">{children}</div>
      <footer className="ui-dialog-foot">{footer}</footer>
    </>
  );
  return (
    <dialog
      ref={dialog}
      className="ui-dialog"
      aria-label={title}
      onCancel={(event) => {
        // The owner unmounts this; a second native close would race it.
        event.preventDefault();
        if (!busy) onClose();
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
