import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { PluginPanelView } from "./plugin-panel-view";

export function PluginToolDialog({
  id,
  panelId,
  label,
  animeId,
  mangaId,
  onClose,
}: {
  id: string;
  panelId: string;
  label: string;
  animeId?: number;
  mangaId?: number;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const close = () => {
    dialog.current?.close();
    onClose();
  };
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(44rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-box border rule bg-base-200 p-5 text-base-content shadow-xl backdrop:bg-black/60 sm:p-6"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const { top, bottom, left, right } =
            event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < left ||
            event.clientX > right ||
            event.clientY < top ||
            event.clientY > bottom
          )
            close();
        }
      }}
    >
      <header className="flex items-center justify-between gap-3">
        <p id={heading} className="font-medium">
          {label}
        </p>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={close}
          aria-label={
            mangaId === undefined ? "Close anime tool" : "Close manga tool"
          }
          autoFocus
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <PluginPanelView
        id={id}
        panelId={panelId}
        title={label}
        animeId={animeId}
        mangaId={mangaId}
      />
    </dialog>
  );
}
